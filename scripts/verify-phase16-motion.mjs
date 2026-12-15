// A matched input test, NOT a frame-rate benchmark. Virtual rAF intervals keep four physics traces comparable.
// Observe the submitted composite shader and RC trace draws, not only the menu's requested backend.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const server = await preview({
  build: { outDir: process.env.MOTION_DIST || 'dist' },
  preview: { host: '127.0.0.1', port: 0, open: false },
});
const tiers = ['ULTRA', 'HIGH', 'BALANCED', 'LOW'];
const output = process.argv[2] || 'artifacts/phase16-motion.json';
const seed = 'PHASE16-RC-AUTO', rows = [];
const cadence = [17, 16, 19, 17, 25, 18, 28, 26, 27, 28, 19, 17, 16, 17, 17, 16];
const motion = [['idle', 2], ['run', 5], ['jet', 12], ['coast', 4], ['landing', 11]];

// Read-only observers: all function arguments, return values, draw order and uniforms remain untouched.
function installMonitor(tier) {
  localStorage.setItem('mininoita_hw_manual_v1', tier);
  const proto = WebGL2RenderingContext.prototype;
  const current = new WeakMap(), trace = new WeakSet(), composite = new WeakSet();
  const backends = new WeakMap(), selected = new WeakMap();
  const { getUniformLocation, useProgram, uniform1i, drawArrays } = proto;
  const data = window.motionAudit = { sequence: [], traces: 0, stage: 'menu', lost: 0, restored: 0 };
  addEventListener('webglcontextlost', e => { if (e.target.id === 'world') data.lost++; }, true);
  addEventListener('webglcontextrestored', e => { if (e.target.id === 'world') data.restored++; }, true);
  proto.getUniformLocation = function (program, name) {
    const location = getUniformLocation.call(this, program, name);
    if (location && this.canvas.id === 'world') {
      if (name === 'u_stepBudget') trace.add(program);
      if (name === 'u_skipBloom') composite.add(program);
      if (name === 'u_backend') backends.set(location, program);
    }
    return location;
  };
  proto.useProgram = function (p) {
    current.set(this, p);
    return useProgram.call(this, p);
  };
  proto.uniform1i = function (loc, value) {
    if (backends.has(loc)) selected.set(backends.get(loc), value);
    return uniform1i.call(this, loc, value);
  };
  proto.drawArrays = function (mode, start, count) {
    const p = current.get(this);
    const result = drawArrays.call(this, mode, start, count);
    if (trace.has(p)) data.traces++;
    if (composite.has(p)) {
      const hero = window.__MININOITA__?.dungeon.wizard.player;
      data.sequence.push({ stage: data.stage, shader: selected.get(p), traces: data.traces,
        x: hero?.x, y: hero?.y, jet: !!hero?.jetting, grounded: !!hero?.grounded });
      data.traces = 0;
    }
    return result;
  };
}

async function recovery(page) {
  await page.clock.resume();
  const result = await page.evaluate(async () => {
    const canvas = document.getElementById('world'), api = window.__GAME_API__, gl = canvas.getContext('webgl2');
    const ext = gl.getExtension('WEBGL_lose_context');
    if (!ext) return { extensionAvailable: false, verified: false };
    const event = name => new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(Error('Missing ' + name)), 20000);
      canvas.addEventListener(name, () => { clearTimeout(timeout); resolve(); }, { once: true });
    });
    const monitor = window.motionAudit;
    monitor.stage = 'recovery';
    const lost = event('webglcontextlost');
    ext.loseContext();
    await lost;
    const down = api.getLightingState();
    await new Promise(resolve => setTimeout(resolve, 250));
    const restored = event('webglcontextrestored');
    ext.restoreContext();
    await restored;
    const after = api.getLightingState();
    for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
    const frames = monitor.sequence.filter(r => r.stage === 'recovery');
    return { extensionAvailable: true, down: down.effective, after: after.effective, reason: after.rcBlockReason,
      lost: monitor.lost, restored: monitor.restored, healthy: !gl.isContextLost(), error: gl.getError(),
      legacySubmissions: frames.filter(r => r.shader === 0).length };
  });
  if (!result.extensionAvailable) return result;
  assert.equal(result.down, 'lost');
  assert.equal(result.after, 'legacy');
  assert.equal(result.lost, 1);
  assert.equal(result.restored, 1);
  assert.ok(result.healthy && result.legacySubmissions > 0);
  assert.equal(result.error, 0);
  return { ...result, verified: true };
}

async function exercise(browser, tier) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  try {
    await page.addInitScript(installMonitor, tier);
    const initial = new Date('2026-01-01T00:00:00Z');
    await page.clock.install({ time: initial });
    await page.clock.pauseAt(new Date(+initial + 1000));
    await page.goto(server.resolvedUrls.local[0] + '?skipBench=1');
    await page.evaluate(async seed => {
      const api = window.__GAME_API__, d = window.__MININOITA__.dungeon;
      await api.startRoguelike(seed, { starterKit: 'oil' });
      api.jumpToDepth(8);
      document.getElementById('skipStory')?.click();
      if (d.run.seed !== seed || d.run.floor !== 8) throw new Error('Wrong matched scenario');
      api.setLightingBackend('auto');
      api.setPaused(false);
    }, seed);
    await page.clock.fastForward(17);
    await page.evaluate(() => { window.motionAudit.sequence.length = 0; });
    let frame = 0;
    const states = [];
    for (const [stage, frames] of motion) {
      if (stage === 'run') await page.keyboard.down('d');
      if (stage === 'jet') await page.keyboard.down('w');
      if (stage === 'coast') await page.keyboard.up('w');
      if (stage === 'landing') {
        await page.keyboard.up('d');
        await page.keyboard.press('x');
      }
      await page.evaluate(s => { window.motionAudit.stage = s; }, stage);
      for (let i = 0; i < frames; i++) {
        await page.clock.fastForward(cadence[frame++ % cadence.length]);
        states.push(await page.evaluate(() => {
          const api = window.__GAME_API__, d = window.__MININOITA__.dungeon;
          const l = api.getLightingState(), p = d.wizard.player;
          return { stage: window.motionAudit.stage, x: p.x, y: p.y, cx: d.camera.x, cy: d.camera.y,
            jet: p.jetting, grounded: p.grounded, vx: p.vx, vy: p.vy, effective: l.effective, requested: l.requested,
            tier: api.getPerformanceState().effectiveQuality,
            dom: document.getElementById('world').dataset.lightingBackend };
        }));
      }
    }
    const { sequence, lost, restored, graphics, lighting, error } = await page.evaluate(() => ({
      ...window.motionAudit, graphics: window.__GAME_API__.getRendererInfo(),
      lighting: window.__GAME_API__.getLightingState(),
      error: document.getElementById('world').getContext('webgl2').getError(),
    }));
    const legacy = sequence.filter(r => r.shader === 0).length;
    const rc = sequence.filter(r => r.shader === 1).length;
    const jet = sequence.filter(r => r.jet).length;
    const traces = sequence.reduce((n, r) => n + r.traces, 0);
    const camera = states.filter(r => r.cx !== states[0].cx || r.cy !== states[0].cy).length;
    const landed = states.some(r => r.stage === 'landing' && r.grounded);
    const summary = { tier, landed, rc, legacy, traces, jet, camera,
      lost, restored, error, submitted: sequence.length };
    console.log(JSON.stringify(summary));
    assert.ok(lighting.supported, JSON.stringify(lighting));
    assert.ok(states.every(r => r.tier === tier && r.requested === 'auto' && r.effective === 'rc' && r.dom === 'rc'));
    assert.ok(sequence.length >= frame / 2 && rc === sequence.length && traces > 0);
    assert.equal(legacy + lost + restored + error, 0);
    assert.ok(jet > 0 && camera > 0 && landed);
    assert.ok(states.some(r => r.stage === 'run' && r.vx > 0 && !r.jet));
    assert.ok(states.some(r => r.stage === 'jet' && r.vy < 0 && r.jet));
    assert.ok(states.some(r => r.stage === 'coast' && !r.jet));
    assert.ok(sequence.some(r => r.jet && r.traces > 0));
    const fallback = tier === 'LOW' ? await recovery(page) : undefined;
    assert.deepEqual(errors, []);
    return { summary, lighting, graphics, states, sequence, fallback, errors };
  } finally {
    await page.close();
  }
}

let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, headless: true,
    args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
  for (const tier of tiers) rows.push(await exercise(browser, tier));
  const path = r => r.states.map(s => [s.stage, s.x, s.y, s.jet, s.grounded, s.cx, s.cy]);
  for (const row of rows.slice(1)) assert.deepEqual(path(row), path(rows[0]), 'matched trajectory');
  const report = { seed, depth: 8, matchedTrajectory: true, cadence, motion,
    browser: browser.version(), renderer: 'Chromium software / SwiftShader',
    clock: 'Playwright controlled rAF deltas (ms), real keyboard and WebGL2, not a throughput measurement',
    legacyDuringNormalMotion: rows.reduce((n, r) => n + r.summary.legacy, 0), recovery: rows.at(-1).fallback, rows };
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({ output, recovery: report.recovery }));
} finally {
  await browser?.close();
  await server.close();
}
