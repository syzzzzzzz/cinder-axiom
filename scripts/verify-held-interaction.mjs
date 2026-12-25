// Exercise the real seeded opening cache with ordinary keyboard/pointer input; no world or player edits.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { writeFile } from 'node:fs/promises';
import tools from './audio-browser.cjs';
import { waitForGame } from './browser-ready.mjs';

const server = await preview({ build: { outDir: process.env.FLOW_DIST || 'dist' },
  preview: { host: '127.0.0.1', port: 0 } });
const browser = await chromium.launch({ executablePath: tools.audioBrowser(chromium),
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const results = [];
async function sample(interact) {
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 650 } });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.addInitScript(() => localStorage.setItem('cinder.onboarding.v1', 'done'));
    const clock = new Date('2026-01-02T00:00:00Z');
    await page.clock.install({ time: clock });
    await page.clock.pauseAt(new Date(+clock + 1000));
    await page.goto(server.resolvedUrls.local[0] + '?skipBench=1');
    await waitForGame(page);
    const advance = async n => {
      for (let i = 0; i < n; i++) await page.clock.fastForward(18);
    };
    const click = async selector => {
      const b = await page.locator(selector).boundingBox();
      assert.ok(b && b.width > 0 && b.height > 0, selector);
      await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    };
    const snap = () => page.evaluate(() => {
      const d = window.__MININOITA__.dungeon, w = d.wizard, p = w.player;
      return { tick: d.sim.ticks, floor: d.run.floor, state: d.run.state, x: p.x, y: p.y, hp: p.hp, vx:p.vx,
        casts:w.wands.casts, held:w.casting, right:w.input.right, opened:[...d.opened],
        gold:d.run.gold, chest:d.chestNearby, dialog:!!document.querySelector('dialog[open]') };
    });
    await click('#hubUtility');
    await page.locator('#hubSeed').fill('NZN-M3N');
    await click('#hubRun button[type=submit]');
    for (let i = 0; i < 90 && !(await page.locator('#runKitPicker[open]').count()); i++) {
      await page.clock.fastForward(17);
      await new Promise(resolve => setTimeout(resolve, 90));
    }
    await click('#runKitPicker [data-starter-kit=oil]');
    await advance(15);
    // Fixture quotas are measured in simulated ticks, not software-render GPU throughput.
    await page.evaluate(() => window.__GAME_API__.setLightingBackend('legacy'));
    const aim = await page.locator('#world').evaluate(e => {
      const r=e.getBoundingClientRect();
      return [r.x+r.width*.7, r.y+r.height*.51];
    });
    await page.mouse.move(...aim);
    await page.mouse.down();
    await page.keyboard.down('d');
    let before = await snap();
    for (let i = 0; i < 150 && before.chest < 0 && before.state === 'playing'; i++) {
      await advance(1);
      before = await snap();
    }
    assert.ok(before.chest >= 0 && before.right && before.held, JSON.stringify(before));
    if (interact) await page.keyboard.press('e');
    const after = await snap();
    await advance(20);
    const settled = await snap();
    // A real modal must still consume held inputs; reopening play must not resurrect them.
    await page.keyboard.press('Escape');
    await advance(2);
    const paused = await snap();
    const pauseOpen = await page.locator('#hubPauseLayer').isVisible();
    await page.keyboard.up('d');
    await page.mouse.up();
    await click('#hubResume');
    await page.clock.fastForward(20);
    await page.mouse.move(...aim);
    await page.mouse.down();
    await advance(5);
    await page.mouse.up();
    const guarded = await snap();
    await page.clock.fastForward(220);
    await page.mouse.down();
    await page.keyboard.down('d');
    await advance(16);
    const resumed = await snap();
    await page.keyboard.up('d');
    await page.mouse.up();
    const row = { interact, before, after, settled, paused, pauseOpen, guarded, resumed, errors };
    console.log('CACHE_HELD_INPUT', JSON.stringify(row));
    return row;
  } finally {
    await ctx.close();
  }
}
try {
  for (const interact of [true, false]) results.push(await sample(interact));
  if (process.argv[2]) await writeFile(process.argv[2], JSON.stringify(results, null, 2));
  for (const r of results) {
    assert.deepEqual(r.errors, []);
    assert.equal(r.after.floor, r.before.floor);
    assert.equal(r.after.state, 'playing');
    assert.equal(r.after.dialog, false);
    assert.equal(r.after.gold-r.before.gold, r.interact ? 10 : 0);
    assert.equal(r.after.opened.length-r.before.opened.length, r.interact ? 1 : 0);
    assert.ok(r.after.right && r.after.held && r.settled.right && r.settled.held, 'non-modal interaction lost input');
    assert.ok(r.settled.x-r.after.x>10 && r.settled.casts>r.after.casts, 'no continued walking or casting');
    assert.ok(r.pauseOpen && !r.paused.right && !r.paused.held && r.paused.tick === r.settled.tick);
    assert.equal(r.guarded.casts, r.settled.casts, 'resume guard leaked fire');
    assert.ok(r.resumed.right && r.resumed.held && r.resumed.casts>r.guarded.casts);
  }
} finally {
  await browser.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
