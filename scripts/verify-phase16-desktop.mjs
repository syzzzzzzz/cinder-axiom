import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { writeFile } from 'node:fs/promises';

const server = await preview({
  build: { outDir: process.env.DESKTOP_DIST || 'dist' },
  preview: { host: '127.0.0.1', port: 0, open: false },
});
let browser;
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH, headless: true, args: ['--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(server.resolvedUrls.local[0] + '?skipBench=1');
  await page.waitForFunction(() => !!window.__GAME_API__);
  await page.evaluate(async () => {
    const api = window.__GAME_API__;
    api.setLightingBackend('legacy');
    await api.startRoguelike('PHASE16-DESKTOP-INPUT', {chooseKit:false,biomeId:'MINES'});
  });
  const coords = () => page.evaluate(() => {
    const w = window.__MININOITA__.wizard, p = w.player;
    return { x: p.x, y:p.y, ticks:p.ticks, casts:w.wands.casts, left:w.input.left, casting:w.casting };
  });
  await page.keyboard.press('Escape');
  const keys = page.locator('#desktopControls');
  await keys.locator('summary').click();
  await keys.locator('select[data-bind="left"]').selectOption('KeyQ');
  assert.equal(await keys.locator('select[data-bind="left"]').inputValue(), 'KeyQ');
  const prefs = page.locator('#visualPrefsPause');
  await prefs.locator('summary').click();
  await prefs.getByLabel('减少晃动与闪白').check();
  await prefs.getByLabel('启用辅助材质纹样').check();
  assert.equal(await page.locator('html').getAttribute('data-motion'), 'reduced');
  assert.equal(await page.locator('#terrainPatterns').isChecked(), true);
  await page.getByRole('button', { name: '继续游玩' }).click();
  const before = await coords();
  await page.keyboard.down('q');
  await page.waitForFunction(x => window.__MININOITA__.wizard.player.x < x - 6, before.x);
  const during = await coords();
  await page.keyboard.up('q');
  await page.waitForFunction(() => !window.__MININOITA__.wizard.input.left);
  const box = await page.locator('#world').boundingBox();
  assert.ok(box && box.width > 300);
  await page.mouse.move(box.x + .65 * box.width, box.y + .44 * box.height);
  await page.mouse.down();
  await page.waitForFunction(casts => window.__MININOITA__.wizard.wands.casts > casts, before.casts);
  await page.mouse.up();
  await page.waitForFunction(() => !window.__MININOITA__.wizard.casting);
  const after = await coords();
  assert.ok(after.casts > before.casts && during.x < before.x);
  const stored = await page.evaluate(() => ({
    motion: localStorage.getItem('cinder.reducedMotion'), patterns: localStorage.getItem('cinder.terrainPatterns'),
    bindings: localStorage.getItem('cinder.controls.v1'),
  }));
  assert.equal(stored.motion, 'on');
  assert.equal(stored.patterns, '1');
  assert.match(stored.bindings, /KeyQ/);
  assert.deepEqual(errors, []);
  const r = { viewport:[1280,900], before,during,after,stored,errors, renderer:'Chromium SwiftShader software' };
  if (process.argv[2]) await writeFile(process.argv[2], JSON.stringify(r, null, 2) + '\n');
  console.log(JSON.stringify(r));
} finally {
  await browser?.close();
  server.httpServer.close();
}
