// CHROMIUM_PATH=/path/to/chromium node scripts/verify-restart.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, logLevel: 'error' });
await server.listen();
let browser;
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--enable-webgl', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('http://127.0.0.1:' + server.httpServer.address().port);
  await page.waitForFunction(() => Boolean(window.__GAME_API__));
  const samples = await page.evaluate(async () => {
    await window.__GAME_API__.startRoguelike('FAIR-QA', { starterKit: 'storm' });
    const dungeon = window.__MININOITA__.dungeon;
    return [true, false].map((shiftKey) => {
      const seed = dungeon.run.seed;
      dungeon.wizard.player.hp = 1;
      dungeon.wizard.player.hurt(5, '测试碎晶');
      dungeon.step();
      const before = dungeon.run.state;
      const t = performance.now();
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyR', shiftKey }));
      return {
        shiftKey, before, after: dungeon.run.state,
        seedChanged: seed !== dungeon.run.seed, handlerMs: performance.now() - t,
      };
    });
  });
  for (const result of samples) {
    assert.equal(result.before, 'dead');
    assert.equal(result.after, 'playing');
    assert.equal(result.seedChanged, !result.shiftKey);
  }
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ rendererRequested: 'SwiftShader', timing: 'synchronous restart (not FPS)', samples }));
} finally {
  await browser?.close();
  await server.close();
}
