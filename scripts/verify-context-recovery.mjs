import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import tools from './audio-browser.cjs';

const dist = process.env.FLOW_DIST || 'dist';
const server = await preview({ build: { outDir: dist },
  preview: { host: '127.0.0.1', port: 0, open: false } });
let browser;
try {
  browser = await chromium.launch({ executablePath: tools.audioBrowser(chromium),
    args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    const allocations = window.audit = {};
    const proto = WebGL2RenderingContext.prototype;
    for (const name of ['createShader', 'createProgram', 'createVertexArray', 'createFramebuffer',
      'createTexture', 'drawArrays']) {
      const original = proto[name];
      proto[name] = function (...args) {
        if (this.canvas.id === 'world' && !this.isContextLost()) {
          allocations[name] = (allocations[name] || 0) + 1;
        }
        return original.apply(this, args);
      };
    }
  });
  await page.goto(server.resolvedUrls.local[0] + '?skipBench=1');
  await page.waitForFunction(() => window.__GAME_API__);
  await page.evaluate(() => {
    const api = window.__GAME_API__;
    api.loadPreset(0);
    api.setPaused(true);
    api.setLightingBackend('rc');
    const canvas = document.querySelector('#world'), gl = canvas.getContext('webgl2');
    const ext = gl.getExtension('WEBGL_lose_context');
    if (!ext) throw Error('WEBGL_lose_context is required');
    const events = [];
    canvas.addEventListener('webglcontextlost', e => events.push({ type: e.type, prevented: e.defaultPrevented }));
    canvas.addEventListener('webglcontextrestored', e => events.push({ type: e.type }));
    window.testGL = { gl, canvas, ext, events };
    window.readOutput = () => {
      const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
      const pixels = new Uint8Array(w * h * 4), colors = new Set();
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      let checksum = 2166136261, lit = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        const color = pixels[i] << 16 | pixels[i + 1] << 8 | pixels[i + 2];
        if (color !== 0) lit++;
        colors.add(color);
        checksum = Math.imul(checksum ^ color, 16777619);
      }
      return { lit, colors: colors.size, checksum: checksum >>> 0, glError: gl.getError(),
        backend: canvas.dataset.lightingBackend, values: { ...window.audit }, events: [...events] };
    };
  });
  const wait = () => page.waitForFunction(() => document.querySelector('#world').dataset.lightingBackend === 'rc' &&
    window.readOutput().colors > 3, { }, { timeout: 20000 });
  assert.equal(await page.evaluate(() => window.__GAME_API__.paintWorldLine('LAVA', 35, 90, 140, 90, 12)), true);
  await wait();
  const initial = await page.evaluate(() => window.readOutput()), cycles = [];
  assert.equal(initial.glError, 0);
  for (let cycle = 0; cycle < 2; cycle++) {
    const previous = await page.evaluate(() => window.readOutput());
    await page.evaluate(() => window.testGL.ext.loseContext());
    await page.waitForFunction(index => window.testGL.events.length === index && window.testGL.gl.isContextLost(),
      cycle * 2 + 1);
    const lost = await page.evaluate(() => ({ backend: window.testGL.canvas.dataset.lightingBackend,
      prevented: window.testGL.events.at(-1).prevented, notice: document.querySelector('#notice').textContent }));
    assert.equal(lost.backend, 'lost');
    assert.equal(lost.prevented, true);
    await page.evaluate(() => window.testGL.ext.restoreContext());
    await page.waitForFunction(index => window.testGL.events.length === index && !window.testGL.gl.isContextLost(),
      cycle * 2 + 2);
    await wait();
    const restored = await page.evaluate(() => window.readOutput());
    assert.ok(restored.lit > 100 && restored.colors > 3);
    assert.equal(restored.glError, 0);
    for (const [key, count] of Object.entries(previous.values))
      assert.ok(restored.values[key] > count, 'recovery did not recreate/run ' + key);
    assert.equal(await page.evaluate(() => document.querySelector('#notice').hidden), true);
    assert.equal(await page.evaluate(i => window.__GAME_API__.paintWorldLine(
      'LAVA', 35, 115 + i * 30, 140, 115 + i * 30, 9), cycle), true);
    await page.waitForFunction(({ checksum, draws }) => {
      const r = window.readOutput();
      return r.checksum !== checksum && r.backend === 'rc' && r.values.drawArrays > draws;
    }, { checksum: restored.checksum, draws: restored.values.drawArrays });
    const changed = await page.evaluate(() => window.readOutput());
    assert.equal(changed.glError, 0);
    const beforeTick = await page.evaluate(() => {
      const tick = window.__MININOITA__.sim.ticks;
      window.__GAME_API__.setPaused(false);
      return tick;
    });
    await page.waitForFunction(({ tick, draws }) => window.__MININOITA__.sim.ticks >= tick + 3 &&
      window.audit.drawArrays > draws, { tick: beforeTick, draws: changed.values.drawArrays });
    const resumed = await page.evaluate(() => {
      window.__GAME_API__.setPaused(true);
      return { tick: window.__MININOITA__.sim.ticks, draws: window.audit.drawArrays };
    });
    cycles.push({ lost, restored, changed, beforeTick, resumed });
  }
  assert.deepEqual(errors, []);
  const report = { source: dist, browser: browser.version(), initial, cycles, errors };
  console.log(JSON.stringify(report, null, 2));
  if (process.argv[2]) await writeFile(process.argv[2], JSON.stringify(report, null, 2) + '\n');
} finally {
  await browser?.close();
  await new Promise(done => server.httpServer.close(done));
}
