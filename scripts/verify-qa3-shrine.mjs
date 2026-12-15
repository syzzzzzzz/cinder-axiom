// Android reports 002 / 003. Use the production UI, only moving the player to the gate
// and providing enough coins to buy the reported magnetic wand.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const server = await preview({
  build: { outDir: process.env.SHOP_DIST || 'dist' },
  preview: { host: '127.0.0.1', port: 0, open: false },
});
let browser;
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH, headless: true, args: ['--enable-unsafe-swiftshader'],
  });
  const viewport = { width: 788, height: 359 };
  const page = await browser.newPage({ viewport, deviceScaleFactor: 3.5, isMobile: true, hasTouch: true });
  page.setDefaultTimeout(60000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(server.resolvedUrls.local[0] + '?skipBench=1&touch=1&native=android');
  await page.waitForFunction(() => !!window.__GAME_API__);
  const initial = await page.evaluate(async () => {
    const api = window.__GAME_API__;
    await api.startRoguelike('154L-R1K', { starterKit: 'oil' });
    api.setPaused(true);
    const d = window.__MININOITA__.dungeon;
    d.run.gold = 43;
    d.wizard.player.reset(d.layout.exit.x, d.layout.exit.y);
    api.stepTicks(1);
    return api.getState().biomeId;
  });
  assert.equal(initial, 'FLOODED');
  // The interact control disappears on pointerdown. A native touch avoids locator retries on pointerup.
  async function tapVisible(selector) {
    const button = page.locator(selector);
    await button.waitFor({ state: 'visible' });
    const r = await button.boundingBox();
    assert.ok(r && r.y >= 0 && r.y + r.height <= viewport.height, selector + ' outside screen');
    await page.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2);
  }
  await tapVisible('#touch-controls [data-touch-id=interact]');
  const panel = page.locator('#dungeonRest');
  await panel.waitFor({ state: 'visible' });
  assert.equal(await page.locator('#rewardGrid button').count(), 3);
  assert.equal(await page.locator('#shrineForge').isVisible(), false);
  const compactHeight = await panel.evaluate(el => el.scrollHeight);
  assert.ok(compactHeight <= viewport.height + 1);
  await tapVisible('#shrineExtras > summary');
  await page.locator('#shrineForge').getByRole('button', { name: '商人 →' }).tap();
  const wand = page.locator('#shrineForge .wi-stock button').last();
  assert.match(await wand.textContent(), /磁葬/);
  const price = await page.evaluate(() => {
    window.originalReward = document.querySelector('#rewardGrid button');
    return window.__MININOITA__.dungeon.gear.market.at(-1).price;
  });
  await wand.evaluate(el => el.scrollIntoView({ block: 'center' }));
  await wand.tap();
  const bought = await page.evaluate(() => {
    const d = window.__MININOITA__.dungeon;
    return {
      gold: d.run.gold, stock: d.gear.market.length, selected: d.run.selected,
      retainedCards: document.querySelector('#rewardGrid button') === window.originalReward,
    };
  });
  assert.deepEqual(bought, { gold: 43 - price, stock: 3, selected: -1, retainedCards: true });
  assert.match(await page.locator('#shrineForge [role=status]').textContent(), /已购买/);
  // Recreate the original report: bottom of the wand editor, purchase made but no free card.
  await panel.evaluate(el => { el.scrollTop = el.scrollHeight; });
  await tapVisible('#descendFloor');
  await page.waitForFunction(() => !document.querySelector('#shrineExtras').open);
  assert.equal(await panel.evaluate(el => el.scrollTop), 0);
  await tapVisible('#rewardGrid button:first-child');
  await page.waitForFunction(() => document.querySelector('#descendFloor').textContent.includes('进入第 2 层'));
  await page.evaluate(() => {
    const dialog = document.querySelector('#shrineLoading');
    window.loadGate = { shownBeforeGeneration: false, dialogs: 0 };
    new MutationObserver(() => {
      if (!dialog.open) return;
      window.loadGate.dialogs++;
      // A second click in the same task must not schedule a second generation.
      document.querySelector('#descendFloor').click();
      requestAnimationFrame(() => {
        window.loadGate.shownBeforeGeneration = dialog.open && window.__GAME_API__.getState().depth === 1;
      });
    }).observe(dialog, { attributes: true, attributeFilter: ['open'] });
  });
  await tapVisible('#descendFloor');
  await page.waitForFunction(() => {
    const s = window.__GAME_API__.getState();
    return s.depth === 2 && !s.paused && s.ticks > 0 && !document.querySelector('#shrineLoading').open;
  });
  const next = await page.evaluate(() => {
    const d = window.__MININOITA__.dungeon;
    return {
      biome: d.run.biomeId, spawn: d.layout.spawn,
      wand: d.wizard.wands.slots[d.wizard.wands.selected].name,
      starters: d.wizard.wands.slots.slice(0, 2).map(q => q.projectile),
      spell: d.run.projectiles.includes('CHAIN_LIGHTNING'),
      gold: d.run.gold, ...window.loadGate,
    };
  });
  assert.equal(next.biome, 'CRYSTAL_HALL');
  assert.deepEqual(next.spawn, { x: 792, y: 196 });
  assert.match(next.wand, /磁葬/);
  assert.deepEqual(next.starters, ['SPARK_BOLT', 'MINING_LASER']);
  assert.equal(next.spell, true);
  assert.equal(next.gold, bought.gold);
  assert.equal(next.dialogs, 1);
  assert.equal(next.shownBeforeGeneration, true);
  assert.equal(await panel.isVisible(), false);
  await tapVisible('#touch-controls [data-touch-id=jump]');
  await page.waitForFunction(() => window.__GAME_API__.getState().player.y < 195);
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ seed: '154L-R1K', viewport, compactHeight, initial, bought, next,
    touchJump: true, environment: 'Chromium touch emulation; not Android hardware', errors }));
} finally {
  await browser?.close();
  server.httpServer.close();
}
