// Run on a built dist or extracted APK. BOOT_BASELINE_DIST adds the eager A/B control.
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import tools from './audio-browser.cjs';

const path = process.env.FLOW_DIST || 'dist';
const before = process.env.BOOT_BASELINE_DIST;

async function scenario(browser, dist, kind) {
  const server = await preview({ build: { outDir: dist }, preview: { host: '127.0.0.1', port: 0, open: false } });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.addInitScript(muteExtension => {
      const stats = window.bootAudit = { compile: [], link: [], polls: [], rows: [], menu: null, extension: null,
        pointer: null, opened: null, firstPresented: null, firstForegroundFrame: null, statusWaitMs: 0 };
      const proto = WebGL2RenderingContext.prototype;
      const navTime = () => performance.now();
      const observe = () => {
        const el = document.getElementById('hubUtility'), gl = document.getElementById('world');
        const b = el?.getBoundingClientRect();
        if (stats.menu !== null && el && b?.width && document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)
          ?.closest('#hubUtility')) {
          if (stats.firstForegroundFrame === null) stats.firstForegroundFrame = navTime();
          stats.rows.push({ at: navTime(), shaders: stats.compile.length, pending: gl?.dataset.renderInit });
        }
        if (gl?.dataset.lightingBackend === 'rc' && stats.firstPresented === null) {
          stats.firstPresented = navTime();
        }
        if (stats.firstPresented === null) requestAnimationFrame(observe);
      };
      const getExtension = proto.getExtension;
      proto.getExtension = function (name) {
        if (name !== 'KHR_parallel_shader_compile' || this.canvas.id !== 'world') {
          return getExtension.call(this, name);
        }
        const ext = muteExtension ? null : getExtension.call(this, name);
        stats.extension = Boolean(ext);
        return ext;
      };
      for (const [name, list] of [['compileShader', 'compile'], ['linkProgram', 'link']]) {
        const original = proto[name];
        proto[name] = function (...args) {
          const start = navTime(), result = original.apply(this, args);
          if (this.canvas.id === 'world') stats[list].push({ at: start, ms: navTime() - start });
          return result;
        };
      }
      const parameter = proto.getProgramParameter;
      proto.getProgramParameter = function (program, id) {
        const start = navTime(), done = parameter.call(this, program, id);
        if (this.canvas.id === 'world') {
          if (id === this.LINK_STATUS) stats.statusWaitMs += navTime() - start;
          if (id === 0x91b1) stats.polls.push({ at: start, done });
        }
        return done;
      };
      addEventListener('cinder:menu-entry', () => { stats.menu ??= navTime(); });
      addEventListener('pointerdown', e => {
        if (e.isTrusted && e.target instanceof Element && e.target.closest('#hubUtility'))
          stats.pointer = { at: navTime(), shaderCount: stats.compile.length,
            pending: document.getElementById('world')?.dataset.renderInit };
      }, true);
      addEventListener('click', e => {
        if (e.isTrusted && e.target instanceof Element && e.target.closest('#hubUtility'))
          stats.opened = document.getElementById('hubUtilityPanel')?.open ? navTime() : null;
      });
      requestAnimationFrame(observe);
    }, kind === 'fallback');
    await page.goto(server.resolvedUrls.local[0] + '?skipBench=1', { waitUntil: 'commit' });
    await page.waitForFunction(() => window.bootAudit.menu !== null, {}, { polling: 8, timeout: 30000 });
    await page.locator('#hubUtility').click();
    await page.locator('#hubUtilityPanel[open]').waitFor();
    const latency = await page.evaluate(() => window.bootAudit);
    assert.ok(latency.pointer && latency.opened, 'real menu input reached the live JS dialog');
    await page.locator('#hubUtilityClose').click();
    await page.waitForFunction(() => document.getElementById('world').dataset.lightingBackend === 'rc',
      {}, { timeout: 30000 });
    const report = await page.evaluate(() => {
      const canvas = document.getElementById('world'), gl = canvas.getContext('webgl2');
      const w = canvas.width, h = canvas.height;
      const rgb = new Uint8Array(w * h * 4), colors = new Set();
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, rgb);
      let sum = 2166136261;
      for (let i = 0; i < rgb.length; i += 4) {
        const pixel = rgb[i] * 65536 + rgb[i + 1] * 256 + rgb[i + 2];
        colors.add(pixel);
        sum = Math.imul(sum ^ pixel, 16777619);
      }
      return { ...window.bootAudit, paint: Object.fromEntries(performance.getEntriesByType('paint')
        .map(entry => [entry.name, entry.startTime])), init: canvas.dataset.renderInit,
        rc: window.__GAME_API__.getLightingState(), colors: colors.size, hash: sum >>> 0, error: gl.getError() };
    });
    assert.ok(report.colors > 32 && report.rc.effective === 'rc' && report.rc.rcWork.levels > 0);
    assert.equal(report.error, 0);
    assert.deepEqual(errors, []);
    if (kind !== 'baseline') {
      assert.ok(report.firstForegroundFrame < report.compile[0].at, 'menu frame precedes any world shaders');
      assert.equal(report.pointer.pending, 'preparing', 'actual tap handled while the render graph is pending');
      assert.ok(report.opened < report.firstPresented, 'menu responds before first completed signal from RC');
      assert.equal(report.init, 'ready');
      assert.equal(report.link.length, 13, 'display, cascades and probe, with no extra links');
      if (kind === 'native' && process.env.BOOT_D3D11 === '1') {
        assert.equal(report.extension, true, 'hardware gate requires the actual KHR extension');
        assert.ok(report.polls.some(p => p.done), 'KHR must finish before first presentation');
      }
      if (kind === 'fallback') {
        assert.equal(report.extension, false);
        assert.equal(report.polls.length, 0);
      } else if (report.extension) {
        assert.ok(report.polls.length >= report.link.length, 'all warmed programs polled on real KHR extension');
      }
    }
    const summary = { kind, fcp: report.paint['first-contentful-paint'], menu: report.menu,
      firstMenuFrame: report.firstForegroundFrame, firstCompile: report.compile[0].at,
      firstClick: report.pointer.at, opens: report.opened, firstRC: report.firstPresented,
      extension: report.extension, pollCount: report.polls.length, shaders: report.compile.length,
      links: report.link.length, statusWaitMs: report.statusWaitMs, colors: report.colors, hash: report.hash };
    console.log('BOOT_SHADER', JSON.stringify(summary));
    return { summary, report };
  } finally {
    await page.close();
    await new Promise(done => server.httpServer.close(done));
  }
}

async function withoutWebGL(dist) {
  const server = await preview({ build: { outDir: dist }, preview: { host: '127.0.0.1', port: 0, open: false } });
  const fallback = await chromium.launch({ executablePath: tools.audioBrowser(chromium),
    args: ['--no-sandbox', '--disable-webgl'] });
  try {
    const page = await fallback.newPage({ viewport: { width: 1280, height: 720 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(server.resolvedUrls.local[0] + '?skipBench=1');
    await page.locator('#hubUtility').click();
    await page.locator('#hubUtilityPanel[open]').waitFor();
    await page.locator('#hubUtilityClose').click();
    await page.waitForFunction(() => document.getElementById('world').dataset.lightingBackend === 'canvas');
    const actual = await page.evaluate(() => {
      const canvas = document.getElementById('world');
      const context = canvas.getContext('2d');
      const paint = context?.getImageData(0, 0, canvas.width, canvas.height).data;
      let nonBlack = 0;
      for (let i = 0; paint && i < paint.length; i += 4) if (paint[i] || paint[i + 1] || paint[i + 2]) nonBlack++;
      return { backend: canvas.dataset.lightingBackend, renderer: canvas.dataset.renderer, nonBlack };
    });
    assert.equal(actual.renderer, 'Canvas 2D');
    assert.ok(actual.nonBlack > 100);
    assert.deepEqual(errors, []);
    console.log('BOOT_SHADER', JSON.stringify({ kind: 'no-WebGL', ...actual, errors }));
    return { summary: { kind: 'no-WebGL', ...actual, errors } };
  } finally {
    await fallback.close();
    await new Promise(done => server.httpServer.close(done));
  }
}

const browser = await chromium.launch({ executablePath: tools.audioBrowser(chromium),
  args: process.env.BOOT_D3D11 === '1' ? ['--use-angle=d3d11', '--enable-webgl', '--ignore-gpu-blocklist'] :
    ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const scenarios = [];
  if (before) scenarios.push(await scenario(browser, before, 'baseline'));
  scenarios.push(await scenario(browser, path, 'native'), await scenario(browser, path, 'fallback'));
  scenarios.push(await withoutWebGL(path));
  if (process.argv[2]) await writeFile(process.argv[2], JSON.stringify(scenarios, null, 2) + '\n');
} finally { await browser.close(); }
