// Run on a production build. FLOW_DIST can point at an older release for a same-machine control.
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import tools from './audio-browser.cjs';

const seed = process.env.ENTRY_SEED || 'fixed-seed-1';
const viewport = { width: 1440, height: 900 };
const outDir = process.env.FLOW_DIST || 'dist';
const server = await preview({ build: { outDir }, preview: { host: '127.0.0.1', port: 0, open: false } });
const errors = [];
const round = n => Math.round(n * 10) / 10;
let browser;
try {
  const args = ['--enable-webgl', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'];
  if (process.platform === 'win32') args.push('--use-angle=d3d11');
  browser = await chromium.launch({ executablePath: tools.audioBrowser(chromium), args });
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(server.resolvedUrls.local[0] + '?skipBench=1');
  await page.waitForFunction(() => !!window.__GAME_API__);
  await page.waitForTimeout(5000);
  const version = await page.evaluate(async seed => {
    const api = window.__GAME_API__, tasks = [], frames = [], marks = {};
    const now = () => performance.now();
    const mark = name => { marks[name] = now(); };
    const observer = new PerformanceObserver(list => {
      for (const e of list.getEntries()) tasks.push([e.startTime, e.duration]);
    });
    if (!PerformanceObserver.supportedEntryTypes.includes('longtask')) throw Error('Long Tasks API required');
    observer.observe({ entryTypes: ['longtask'] });
    const frame = t => { frames.push(t); requestAnimationFrame(frame); };
    window.entryAudit = { tasks, frames, marks, mark };
    await new Promise(resolve => requestAnimationFrame(t => { frame(t); resolve(); }));
    mark('start');
    const state = await api.startRoguelike(seed);
    mark('ready');
    if (state.loading || state.depth !== 1) throw Error('Unexpected entry state');
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    mark('presented');
    return (await (await fetch('./cinder-build.json')).json()).version;
  }, seed);
  await page.waitForTimeout(2700);
  await page.locator('#world').click({ force: true });
  await page.waitForTimeout(6000);
  const mark = name => page.evaluate(n => {
    window.entryAudit.mark(n);
    return window.__GAME_API__.getState().ticks;
  }, name);
  const fromTick = await mark('walk');
  await page.keyboard.down('d');
  for (let i = 0; i < 3; i++) {
    await page.waitForTimeout(1100);
    await page.keyboard.press('Space');
  }
  await page.keyboard.up('d');
  const toTick = await mark('end');
  await page.waitForTimeout(300);
  const { frames, marks, tasks, renderer } = await page.evaluate(() => {
    const { frames, marks, tasks } = window.entryAudit;
    const gl = document.querySelector('#world').getContext('webgl2');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    const renderer = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl ? 'WebGL2' : 'Canvas2D';
    return { frames, marks, tasks, renderer };
  });
  function measure(start, end) {
    const gaps = frames.slice(1).flatMap((t, i) => t > start && t <= end ? [t - frames[i]] : []);
    gaps.sort((a, b) => a - b);
    const pct = q => round(gaps[Math.ceil(q * gaps.length) - 1] ?? 0);
    // Count overlapping tasks by their real start time, even if delivered by the observer much later.
    const durations = tasks.filter(([t, d]) => t + d > start && t < end).map(([, d]) => d);
    return { elapsedMs: round(end - start), longestTaskMs: Math.max(0, ...durations), frames: gaps.length,
      p95Ms: pct(.95), p99Ms: pct(.99), peakFrameMs: pct(1) };
  }
  const entry = measure(marks.start, marks.presented), walk = measure(marks.walk, marks.end);
  const result = { version, seed, viewport, browser: browser.version(), renderer,
    readyMs: round(marks.ready - marks.start), entry, walk: { ...walk, fromTick, toTick }, errors };
  console.log(JSON.stringify(result));
  if (process.argv[2]) await writeFile(process.argv[2], JSON.stringify(result, null, 2) + '\n');
  assert.deepEqual(errors, []);
  assert.ok(toTick > fromTick && walk.frames > 0, 'No simulation progress');
  if (process.env.ENTRY_CHECK === '1') assert.ok(entry.longestTaskMs < 500, 'Entry exceeded the 500 ms task budget');
} finally {
  await browser?.close();
  await server.close();
}
