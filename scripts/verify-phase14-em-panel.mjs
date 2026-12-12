import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const server = await preview({
  build: { outDir: process.env.LAB_EM_DIST || 'dist' },
  preview: { host: '127.0.0.1', port: 0, open: false },
});
let browser;
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH, headless: true,
    args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(server.resolvedUrls.local[0] + '?skipBench=1');
  await page.waitForFunction(() => Boolean(window.__GAME_API__));
  const renderer = await page.evaluate(() => {
    const gl = document.getElementById('world').getContext('webgl2');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'masked';
  });
  const visible = async id => page.locator('#' + id).isVisible();
  const pick = async id => page.locator('#preset').selectOption(String(id));
  const advance = n => page.evaluate(steps => {
    window.__GAME_API__.setPaused(true);
    window.__GAME_API__.stepTicks(steps);
  }, n);
  async function sample(mode) {
    await page.locator('#emView').selectOption(mode);
    assert.ok(await visible('emOverlay'));
    const lit = await page.locator('#emOverlay').evaluate(canvas => {
      const ctx = canvas.getContext('2d');
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let count = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i]) count++;
      return count;
    });
    assert.ok(lit > 0, 'empty overlay ' + mode);
    return lit;
  }
  await page.locator('[data-page=sandbox]').click();
  await page.locator('#hubLabs button', { hasText: '电磁感应' }).click();
  assert.ok(await visible('emView') && !(await visible('emOverlay')));
  await advance(6);
  const fields = {};
  for (const mode of ['v', 'j', 'b', 'bz']) fields[mode] = await sample(mode);
  const induction = await page.locator('#emReading').textContent();
  assert.ok(await page.locator('#emOverlay').evaluate(el => getComputedStyle(el).pointerEvents === 'none'));
  await page.locator('#emDriveType').click();
  assert.match(await page.locator('#emDriveType').textContent(), /切为交变/);
  await page.locator('#emDrive').press('Home');
  assert.equal(await page.locator('#emDriveValue').textContent(), '-36');
  await pick(23);
  assert.ok(await visible('emView') && !(await visible('emOverlay')) && !(await visible('emDrive')));
  await advance(70);
  const currentPixels = await sample('j');
  const chemistry = await page.locator('#emReading').textContent();
  assert.match(chemistry, /产氢 [1-9]\d* 格/);
  assert.match(chemistry, /Jx -0\.00[1-9]/);
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(await visible('emView'));
  assert.ok(await page.locator('#emControls').evaluate(el => el.getBoundingClientRect().right <= window.innerWidth));
  await pick(20);
  await page.locator('#windSection').waitFor({ state: 'visible' });
  assert.ok(!(await visible('emControls')) && !(await visible('emOverlay')));
  assert.ok(await visible('windPressure') && await visible('windArrows') && await visible('extraLab'));
  await pick(21);
  assert.ok(await visible('extraLab'));
  assert.equal(await page.evaluate(() => document.body.classList.contains('debug-open')), false);
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ renderer, fields, induction, currentPixels, chemistry, f1: false, errors }));
} finally {
  await browser?.close();
  server.httpServer.close();
}
