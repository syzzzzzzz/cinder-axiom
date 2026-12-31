import { inspectCheckpoint, installCheckpoint } from './checkpoint-browser-store.mjs';
// Read the application's committed IndexedDB slot, not a debug serialization of live JS objects.
// Only copy those opaque bytes to the same origin in an entirely new Chromium process.
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright-core';
import tools from './audio-browser.cjs';
import { waitForGame } from './browser-ready.mjs';

const snap = page => page.evaluate(() => {
  const d = window.__MININOITA__.dungeon, a = d.run.ascension;
  return {tick:d.sim.ticks, state:d.run.state, level:a.level, owned:[...a.owned], charge:a.charge,
    slot:d.wizard.wands.selected, offers:[...a.offers], earned:a.earned, kills:d.run.kills};
});

async function readPacket(page,tick) {
  const row=await inspectCheckpoint(page,{packet:true,expectedTick:tick});
  return row?.packet??null;
}
export async function coldRewardChoice(page, choice, pump) {
  const before = await snap(page), until = Date.now() + 90000;
  let packet;
  while (Date.now() < until) {
    packet = await readPacket(page, before.tick);
    if (packet) break;
    await pump(); await delay(60);
  }
  assert.ok(packet, 'Pending draft was never committed by the normal autosave');
  const cold = await chromium.launch({executablePath:tools.audioBrowser(chromium),
    args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  try {
    const fresh = await cold.newPage({viewport:{width:844,height:390}});
    const errors = [];
    fresh.on('pageerror', e => errors.push(e.message));
    const origin = new URL(page.url()).origin;
    await fresh.goto(origin + '/cinder-build.json');
    await installCheckpoint(fresh,packet);
    await fresh.goto(origin + '/?skipBench=1');
    await waitForGame(fresh);
    await fresh.locator('#hubContinue').click({timeout:90000});
    const modal = fresh.locator('#ascension-choice:modal');
    await modal.waitFor({state:'visible',timeout:90000});
    assert.deepEqual(await snap(fresh), before);
    const cards = await modal.locator('[data-power]').evaluateAll(ns => ns.map(n => n.dataset.power));
    assert.deepEqual(cards,before.offers);
    await delay(150);
    assert.equal((await snap(fresh)).tick,before.tick,'fresh process must not tick behind its modal');
    await modal.locator('[data-power]').nth(choice).click();
    const after = await snap(fresh);
    assert.equal(after.state,'playing'); assert.equal(after.level,before.level+1);
    assert.equal(after.charge,before.charge-5);
    assert.equal(after.owned.filter(q => q === cards[choice]).length,1);
    assert.deepEqual(errors,[]);
    console.log('COLD-CHOICE',JSON.stringify({bytes:Buffer.from(packet,'base64').length,
      freshProcess:true, warmupTicks:0, before, after, errors}));
  } finally { await cold.close(); }
}
