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

async function readPacket(page, tick) {
  return page.evaluate(expected => new Promise((resolve, reject) => {
    const open = indexedDB.open('cinder-axiom-dungeon', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('checkpoints');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const query = db.transaction('checkpoints').objectStore('checkpoints').get('current');
      query.onerror = () => { db.close(); reject(query.error); };
      query.onsuccess = async () => {
        db.close();
        const blob = query.result;
        if (!blob) return resolve(null);
        try {
          const h = new DataView(await blob.slice(0,40).arrayBuffer());
          if (Number(h.getBigUint64(16,true)) !== expected) return resolve(null);
          const reader = new FileReader();
          reader.onerror = () => reject(reader.error);
          reader.onload = () => resolve(reader.result.split(',')[1]);
          reader.readAsDataURL(blob);
        } catch (error) { reject(error); }
      };
    };
  }), tick);
}

async function installPacket(page, packet) {
  await page.evaluate(encoded => new Promise((resolve, reject) => {
    const open = indexedDB.open('cinder-axiom-dungeon', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('checkpoints');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result, tx = db.transaction('checkpoints','readwrite');
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onabort = () => { db.close(); reject(tx.error); };
      const bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
      tx.objectStore('checkpoints').put(new Blob([bytes]), 'current');
    };
  }), packet);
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
    await installPacket(fresh, packet);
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
