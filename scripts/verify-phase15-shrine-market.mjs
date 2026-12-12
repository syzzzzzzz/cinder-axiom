import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const server = await preview({
  build: { outDir: process.env.SHOP_DIST || 'dist' }, preview: { host: '127.0.0.1', port: 0, open: false },
});
let browser;
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH, headless: true, args: ['--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  await page.goto(server.resolvedUrls.local[0] + '?skipBench=1');
  await page.waitForFunction(() => !!window.__GAME_API__);
  await page.evaluate(() => {
    const api = window.__GAME_API__;
    api.setLightingBackend('legacy');
    api.jumpToDepth(2, 'MINES', []);
    const d = window.__MININOITA__.dungeon;
    d.run.seed = 'PHASE15-SIDEVAULT';
    api.jumpToDepth(2, 'MINES', []);
    api.setPaused(true);
    const p = d.wizard.player, v = d.tower.vault;
    if (!v) throw new Error('Published production path should supply an optional vault for this fixture');
    p.reset(v.x + 8, v.y + 32);
    api.stepTicks(1);
  });
  await page.getByRole('button', { name: '密库 · E 布置样品' }).waitFor();
  await page.keyboard.press('e');
  await page.waitForFunction(() => window.__MININOITA__.dungeon.tower.vault.supplied);
  await page.evaluate(() => {
    const api = window.__GAME_API__, d = window.__MININOITA__.dungeon, p = d.wizard.player;
    d.run.gold = 43;
    p.reset(d.layout.exit.x, d.layout.exit.y);
    api.stepTicks(1);
  });
  const gate = page.locator('#portalHint');
  await gate.waitFor({ state: 'visible' });
  await gate.click();
  const forge = page.locator('#shrineForge');
  await forge.waitFor({ state: 'visible' });
  await forge.getByRole('button', { name: '商人 →' }).click();
  const shelf = forge.locator('.wi-stock button');
  assert.equal(await shelf.count(), 4);
  const text = await shelf.first().textContent();
  assert.ok(text?.includes('灌注瓶'));
  const before = await page.evaluate(() => {
    const d = window.__MININOITA__.dungeon;
    return { price: d.gear.market[0].price, gold: d.run.gold, choices: d.run.choices.length };
  });
  await shelf.first().click();
  const after = await page.evaluate(() => {
    const d = window.__MININOITA__.dungeon;
    return { gold: d.run.gold, choices: d.run.choices.length, stock: d.gear.market.length };
  });
  assert.equal(before.gold - after.gold, before.price);
  assert.equal(after.choices, 3);
  assert.equal(after.stock, 3);
  assert.equal(await shelf.count(), 3);
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ before, after, firstOffer: text, realVaultInput: true, renderer: 'Chromium software', errors }));
} finally {
  await browser?.close();
  server.httpServer.close();
}
