import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } });
let browser;
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH, headless: true, args: ['--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(server.resolvedUrls.local[0] + '?skipBench=1');
  await page.waitForFunction(() => !!window.__GAME_API__);
  const layout = await page.evaluate(() => {
    const api = window.__GAME_API__;
    api.setLightingBackend('legacy');
    const d = window.__MININOITA__.dungeon;
    d.run.seed = 'PHASE15-LESSON';
    api.jumpToDepth(1, 'MINES', []);
    const bottled = d.gear.items.find(q => q.kind === 'bottle' && q.bottle === 'OIL' &&
      Math.abs(q.x - d.layout.spawn.x) < 80 && Math.abs(q.y - d.layout.spawn.y) < 24);
    if (!bottled) throw Error('Missing live lesson bottle');
    const player = d.wizard.player;
    player.reset(d.layout.spawn.x, d.layout.spawn.y - 24);
    return { spawn: d.layout.spawn, bottle: bottled };
  });
  await page.keyboard.press('x');
  await page.waitForFunction(() => {
    const p = window.__MININOITA__.dungeon.wizard.player;
    return p.diving || p.stamina < p.staminaMax;
  });
  const poured = await page.evaluate(() => {
    const d = window.__MININOITA__.dungeon;
    const p = d.wizard.player;
    p.reset(d.layout.spawn.x, d.layout.spawn.y);
    d.wizard.aimX = p.x - 15;
    d.wizard.aimY = p.y + 4;
    const stock = d.run.anvil.bottles;
    stock.OIL = 1;
    const send = code => window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true }));
    send('KeyV');
    return stock.OIL;
  });
  assert.equal(poured, 0);
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ layout, diveKey: 'X', pourKey: 'V', remainingBottledOil: poured,
    renderer: 'Chromium software', errors }));
} finally {
  await browser?.close();
  server.httpServer.close();
}
