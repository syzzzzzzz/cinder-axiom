/** Actual Android-packaged frontend or Vite dist, with Chromium native touch events. */
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { waitForGame } from './browser-ready.mjs';

const server = await preview({
  build: { outDir: process.env.HOTFIX_DIST || 'dist' },
  preview: { host: '127.0.0.1', port: 0, open: false },
});
let browser;
const results = [];
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  for (const [width, height] of [[788, 359], [844, 390], [390, 844]]) {
    const context = await browser.newContext({
      viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 3.5,
    });
    try {
      const page = await context.newPage();
      const cdp = await context.newCDPSession(page);
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      const start = new Date('2026-01-01T00:00:00Z');
      await page.clock.install({ time: start });
      await page.clock.pauseAt(new Date(+start + 1000));
      await page.goto(server.resolvedUrls.local[0] + '?skipBench=1&touch=1&native=android');
      await waitForGame(page);
      await page.evaluate(async () => {
        const game = window.__GAME_API__;
        await game.startRoguelike('154L-R1K', { starterKit: 'oil' });
        game.setPaused(false);
      });
      for (let i = 0; i < 3; i++) await page.clock.fastForward(17);
      const tap = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
      const snap = () => page.evaluate(() => {
        const w = window.__MININOITA__.wizard;
        return { casts: w.wands.casts, casting: w.casting, tap: w.fireTap };
      });
      const box = await page.locator('[data-touch-id=cast]').boundingBox();
      const cast = { x: box.x + box.width / 2, y: box.y + box.height / 2, id: 1 };
      assert.ok(!await page.locator('#qaBug').isVisible(), 'BUG stays inside pause');
      const blank = await page.locator('#world').evaluate(canvas => {
        const r = canvas.getBoundingClientRect();
        for (let y = r.top + 8; y < r.bottom - 8; y += 8) {
          for (let x = Math.max(r.left + 8, innerWidth * .51); x < r.right - 8; x += 8) {
            if (document.elementFromPoint(x, y) === canvas) return { x, y, id: 1 };
          }
        }
        throw Error('no unobscured canvas point');
      });
      await page.clock.fastForward(205); // Test accidental taps outside the initial focus guard.
      const initial = await snap();
      await tap('touchStart', blank);
      await tap('touchEnd');
      await page.clock.fastForward(34);
      assert.deepEqual(await snap(), initial, 'a stray canvas tap never fires');
      await tap('touchStart', cast);
      await tap('touchMove', { ...cast, x: cast.x + 4 });
      assert.deepEqual(await snap(), initial, 'small jitter must not start automatic fire');
      await tap('touchEnd');
      await page.clock.fastForward(34);
      const fired = { ...initial, casts: initial.casts + 1 };
      assert.deepEqual(await snap(), fired, 'release on Attack queues one shot, even for a slightly shaky tap');
      for (let i = 0; i < 30; i++) await page.clock.fastForward(17);
      assert.deepEqual(await snap(), fired, 'no repeated fire after releasing');

      await tap('touchStart', cast);
      await tap('touchCancel');
      await page.clock.fastForward(221);
      assert.deepEqual(await snap(), fired, 'a canceled press cannot start the hold timer');

      await tap('touchStart', cast);
      await page.clock.fastForward(170);
      assert.equal((await snap()).casting, false, 'hold remains armed but not firing before threshold');
      await page.clock.fastForward(51);
      const held = await snap();
      assert.ok(held.casting && held.casts > fired.casts);
      await tap('touchEnd');
      await page.clock.fastForward(17);
      assert.equal((await snap()).casting, false, 'release stops held fire');
      for (let i = 0; i < 30; i++) await page.clock.fastForward(17);
      const beforeDrag = await snap();
      await tap('touchStart', cast);
      await tap('touchMove', { ...cast, x: cast.x - 32, y: cast.y - 18 });
      await page.clock.fastForward(34);
      assert.ok((await snap()).casts > beforeDrag.casts, 'deliberate drag casts without waiting');
      await tap('touchCancel');
      assert.equal((await snap()).casting, false);
      assert.deepEqual(errors, []);
      results.push({ width, height, strayTapsCast: false, attackTap: 1, releaseAndCancelStop: true,
        holdAndAimCast: true });
    } finally { await context.close(); }
  }
  const report = { browser: browser.version(), cases: results };
  if (process.argv[2]) await writeFile(process.argv[2], JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report));
} finally {
  await browser?.close();
  await new Promise(done => server.httpServer.close(done));
}
