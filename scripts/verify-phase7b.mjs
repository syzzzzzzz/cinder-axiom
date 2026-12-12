// Exercise the existing game UI and live WebGL2 pipeline, not a reimplementation.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('../', import.meta.url));
const dir = resolve(process.argv[2] ?? join(root, 'artifacts', 'phase-7b-browser'));
const report = { scenarios: {}, errors: [], status: 'running' };
const persist = () => writeFile(join(dir, 'browser-7b.json'), JSON.stringify(report, null, 2) + '\n');
await mkdir(dir, { recursive: true });
let server, browser, page;
try {
  server = await createServer({
    root, server: { host: '127.0.0.1', port: 0, hmr: false }, logLevel: 'error',
  });
  await server.listen();
  const software = process.env.MININOITA_SWIFTSHADER === '1';
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--enable-webgl', '--ignore-gpu-blocklist', ...(software
      ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [])],
  });
  page = await browser.newPage({ viewport: { width: 1360, height: 900 } });
  page.on('pageerror', (error) => report.errors.push(error.message));
  page.on('console', (entry) => {
    if (entry.type() === 'error') report.errors.push(entry.text());
    if (/RC render failed|Radiance Cascades unavailable/.test(entry.text())) report.errors.push(entry.text());
  });
  await page.goto('http://127.0.0.1:' + server.httpServer.address().port);
  await page.waitForFunction(() => typeof window.__GAME_API__?.setJfaAcceleration === 'function');
  const api = (action, ...args) => page.evaluate(
    ([name, values]) => window.__GAME_API__[name](...values), [action, args],
  );
  const raf = (n) => page.evaluate(
    (count) => new Promise((done) => {
      function frame() {
        if (--count === 0) done();
        else requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
    }), n,
  );
  const open = async (name) => {
    await api('setMode', 'MENU');
    await page.getByRole('button', { name: '上帝沙盒' }).click();
    await page.getByRole('button', { name }).click();
    await raf(2);
  };
  report.graphics = await api('getRendererInfo');
  report.gpuTimingSupported = (await api('getGpuMetrics')).gpuTimingSupported;
  if (software) assert.equal(report.graphics.hardwareAccelerated, false);
  assert.equal((await api('setLightingBackend', 'rc')).effective, 'rc');
  assert.equal(await page.locator('#world').getAttribute('data-renderer'), 'WebGL2');

  await open(/晶石与暗影大教堂/);
  await api('setLightingBackend', 'rc');
  await page.keyboard.press('F1');
  const jfa = page.getByRole('checkbox', { name: /JFA/ });
  await jfa.uncheck({ force: true, timeout: 90000 });
  assert.equal((await api('getLightingState')).jfaAcceleration, false);
  await jfa.check({ force: true, timeout: 90000 });
  assert.equal((await api('getLightingState')).jfaAcceleration, true);
  const bounce = page.getByRole('checkbox', { name: '彩色反弹光' });
  await bounce.uncheck({ force: true, timeout: 90000 });
  assert.equal(await page.evaluate(() => window.__DEBUG_METRICS__.multiBounceGI), false);
  await bounce.check({ force: true, timeout: 90000 });
  assert.equal(await page.evaluate(() => window.__DEBUG_METRICS__.multiBounceGI), true);
  await api('setLightingBackend', 'split');
  await raf(3);
  const split = await api('getLightingState');
  assert.equal(split.effective, 'split');
  assert.equal(await page.locator('#rcGrip').isVisible(), true);
  await page.screenshot({ path: join(dir, '7b-rc-split.png'), timeout: 90000 });
  report.scenarios.split = split;
  console.log('Verified F1 and split controls.');
  await persist();
  await api('setLightingBackend', 'rc');

  await open(/晶石透镜光热台/);
  assert.equal((await api('getState')).showcase.id, 17);
  await page.keyboard.press('F2');
  assert.equal(await page.locator('#world').getAttribute('data-science-view'), 'thermal');
  await api('triggerShowcase');
  await api('setPaused', false);
  await page.waitForFunction(() => {
    const metrics = window.__GAME_API__.getOpticalMetrics();
    return metrics && metrics.acceptedEnergy > 0 && metrics.samples >= 2;
  }, null, { timeout: 120000 });
  await api('setPaused', true);
  await raf(4);
  report.scenarios.optical = await api('getOpticalMetrics');
  console.log('Verified live optical readback.', report.scenarios.optical);
  await persist();
  await page.screenshot({ path: join(dir, '7b-optical-thermal.png'), timeout: 90000 });

  await open(/缺氧回燃与蒸汽压力舱/);
  assert.equal((await api('getState')).showcase.id, 18);
  await api('setLightingBackend', 'legacy');
  const chambers = await page.evaluate(() => {
    const api = window.__GAME_API__;
    api.stepTicks(48);
    const sealed = api.getAtmosphereMetrics();
    const opened = api.triggerShowcase();
    api.stepTicks(24);
    return { sealed, opened, after: api.getAtmosphereMetrics() };
  });
  assert.equal(chambers.sealed.backdrafts, 0);
  assert.equal(chambers.opened, true);
  assert(chambers.after.backdrafts > 0);
  assert(chambers.after.steamBreaks > 0);
  report.scenarios.atmosphere = chambers;
  console.log('Verified atmospheric chambers.');
  await page.screenshot({ path: join(dir, '7b-atmosphere-chambers.png'), timeout: 90000 });

  assert.deepEqual(report.errors, []);
  report.status = 'passed';
} catch (error) {
  report.status = 'failed';
  report.failure = error.stack ?? String(error);
  if (page) {
    report.lastState = await page.evaluate(() => ({
      state: window.__GAME_API__?.getState(),
      optics: window.__GAME_API__?.getOpticalMetrics(),
      atmosphere: window.__GAME_API__?.getAtmosphereMetrics(),
      view: document.querySelector('#world').dataset.scienceView,
    })).catch(() => null);
  }
  throw error;
} finally {
  await persist();
  try { await browser?.close(); } finally { await server?.close(); }
}
