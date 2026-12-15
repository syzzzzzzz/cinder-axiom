// Chromium touch emulation exercising the same controls as Android, not a handset result.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { chromium } from 'playwright-core';
import { createServer, preview } from 'vite';
import browserTools from './audio-browser.cjs';

const output = process.argv[2] ?? 'artifacts/android-touch-hotfix.json';
const dist = process.env.HOTFIX_DIST, bind = { host: '127.0.0.1', port: 0 };
const server = dist ? await preview({ build: { outDir: dist }, preview: bind }) :
  await createServer({ logLevel: 'error', server: { ...bind, hmr: false } });
let browser;
const results = [];
try {
  if ('listen' in server) await server.listen();
  const url = 'http://127.0.0.1:' + server.httpServer.address().port + '/?skipBench=1&touch=1&native=android';
  browser = await chromium.launch({ executablePath: browserTools.audioBrowser(chromium), args: [
    '--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
  ] });
  for (const [width, height] of [[844, 390], [915, 412]]) {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true });
    const page = await context.newPage(), cdp = await context.newCDPSession(page), errors = [];
    page.setDefaultTimeout(8000);
    page.on('pageerror', error => errors.push(error.message));
    function touch(type, touchPoints) { return cdp.send('Input.dispatchTouchEvent', { type, touchPoints }); }
    async function tap(point) {
      await touch('touchStart', [{ ...point, id: 1 }]);
      await touch('touchEnd', []);
    }
    const key = id => page.locator('#touch-controls [data-touch-id=' + id + ']');
    async function tapElement(locator) {
      await locator.waitFor();
      await locator.scrollIntoViewIfNeeded();
      const bounds = await locator.boundingBox();
      await tap({ x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 });
    }
    const tapKey = id => tapElement(key(id));
    const tile = async (x, y, m) => page.evaluate(({ x, y, m }) => {
      const sim = window.__MININOITA__.sim;
      if (m !== undefined) sim.brush(x, y, 3, m);
      return sim.world.mat[y * sim.world.width + x];
    }, { x, y, m });
    const canvasPoint = async (x, y) => page.evaluate(({ x, y }) => {
      const r = document.querySelector('#world').getBoundingClientRect();
      const v = window.__GAME_API__.getState().viewport;
      const pos = { x: r.left + (x + .5 - v.x) * r.width / v.width, y: r.top + (y + .5 - v.y) * r.height / v.height };
      const target = document.elementFromPoint(pos.x, pos.y)?.id;
      return { ...pos, target };
    }, { x, y });
    const at = async (x, y) => {
      const { target, ...point } = await canvasPoint(x, y);
      assert.equal(target, 'world', 'expected unobstructed canvas');
      return point;
    };
    await page.goto(url);
    console.log(width + '×' + height + ': loaded');
    await page.waitForFunction(() => !!window.__GAME_API__);
    await page.evaluate(() => {
      window.__GAME_API__.setLightingBackend('legacy');
      window.__GAME_API__.openCounterfactualLab(12, 'TOUCH-QA');
      window.__GAME_API__.setPaused(true);
    });
    await key('erase').waitFor();
    console.log('  sandbox toolbar mounted');
    const panel = page.locator('#cfPanel');
    assert.equal(await panel.evaluate(el => el.open), false);
    await panel.locator('summary').tap();
    assert.equal(await panel.evaluate(el => el.open), true);
    assert.equal(await tile(105, 140, 0), 0);
    await tap(await at(105, 140));
    await page.waitForFunction(() => !document.querySelector('#cfPanel').open);
    assert.equal(await tile(105, 140), 0, 'outside tap must not paint behind the panel');

    console.log('  backdrop dismiss passed');
    await tapKey('drawer');
    await page.locator('#probeTool').tap();
    assert.equal(await page.locator('#probeTool').getAttribute('aria-pressed'), 'true');
    await tapKey('erase');
    assert.equal(await key('erase').getAttribute('aria-pressed'), 'true');
    assert.equal(await key('erase').textContent(), '擦除中');
    assert.equal(await page.locator('#probeTool').getAttribute('aria-pressed'), 'false');
    assert.equal(await tile(130, 140, 4), 4);
    await tap(await at(130, 140));
    assert.equal(await tile(130, 140), 0, 'first gesture after one eraser selection must erase');
    for (const x of [150, 155, 160, 165, 170, 175]) await tile(x, 140, 4);
    await touch('touchStart', [{ ...await at(150, 140), id: 1 }]);
    await touch('touchMove', [{ ...await at(175, 140), id: 1 }]);
    await touch('touchEnd', []);
    assert.equal(await tile(165, 140), 0, 'eraser drag follows the gesture');

    console.log('  first tap and eraser drag passed');
    await tapKey('drawer');
    await tapElement(page.locator('#touch-tool-drawer [data-m="4"]'));
    assert.equal(await key('erase').getAttribute('aria-pressed'), 'false');
    await page.locator('#touch-tool-drawer').waitFor({ state: 'hidden' });
    await tap(await at(105, 140));
    assert.equal(await tile(105, 140), 4, 'material selection immediately replaces eraser');

    console.log('  material edit passed');
    await tapKey('pause');
    await page.locator('#hubPauseLayer').waitFor();
    await tap({ x: 20, y: height / 2 });
    await page.locator('#hubPauseLayer').waitFor({ state: 'hidden' });
    await tapKey('drawer');
    await page.locator('#touch-tool-drawer').waitFor();
    await tap(await at(245, 72));
    await page.locator('#touch-tool-drawer').waitFor({ state: 'hidden' });
    assert.equal(await key('drawer').getAttribute('aria-expanded'), 'false');
    assert.deepEqual(errors, []);
    results.push({ width, height, firstTapAndDragErase: true, switchesFromProbeAndToWood: true,
      pauseAndToolAndFactorsBackdropDismiss: true, clickThrough: false, pageErrors: errors });
    await context.close();
  }
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, JSON.stringify({ environment: 'Chromium touch emulation; no actual Android device', results },
    null, 2) + '\n');
  console.log(JSON.stringify(results));
} finally {
  await browser?.close();
  if ('close' in server) await server.close();
  else server.httpServer.close();
}
