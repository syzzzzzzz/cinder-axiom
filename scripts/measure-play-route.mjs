// Real seeded production entry and held trusted touch, natural rAF only. No simulated clocks or forced steps.
// Run the SAME command against each built directory on the same machine; keep the full results, not just means.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { preview } from 'vite';
import { chromium } from 'playwright-core';
import tools from './audio-browser.cjs';
const [dir = 'dist', output = 'route-perf.json', mode = 'auto'] = process.argv.slice(2);
assert.ok(['auto', 'LOW'].includes(mode));
for (const name of ['thermal-scalar', 'thermal-simd', 'field-solver'])
  assert.ok(WebAssembly.validate(await readFile(join(dir, 'wasm', name + '.wasm'))), 'Requires a release build');
const seed = 'AUDIT-PLAIN', errors = [];
const srv = await preview({ build: { outDir: resolve(dir) }, preview: { host: '127.0.0.1', port: 0 } });
let browser;
try {
  browser = await chromium.launch({ executablePath: tools.audioBrowser(chromium), headless:true, args: [
    '--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
  ] });
  const page = await browser.newPage({ viewport: { width: 915, height: 412 }, deviceScaleFactor: 2.625,
    hasTouch: true, isMobile: true, userAgent: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 ' +
      '(KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36' });
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(mode => {
    localStorage.setItem('mininoita_hw_manual_v1', mode);
    localStorage.setItem('cinder.onboarding.v1', 'done');
    // The game's capture listeners intentionally consume control events. Observe first, never intercept.
    window.routeEvents = [];
    for (const name of ['pointerdown', 'pointermove']) addEventListener(name, e => {
      if (e.isTrusted && e.pointerType === 'touch' && window.routeArmed) {
        window.routeEvents.push({ stamp:e.timeStamp, tick:window.__MININOITA__.sim.ticks, event:name });
      }
    }, true);
  }, mode);
  await page.goto(srv.resolvedUrls.local[0] + '?skipBench=1&native=android&touch=1');
  await page.waitForFunction(() => !!window.__GAME_API__?.getGpuMetrics);
  const cdp = await page.context().newCDPSession(page);
  // Default floating stick: press inside the unobstructed lower-left movement zone, then hold due east.
  await page.evaluate(seed => window.__GAME_API__.startRoguelike(seed,{starterKit:'oil'}),seed);
  // Compile asynchronously in the real foreground. Don't call menu preparation a combat frame.
  await page.waitForFunction(() => document.querySelector('#world')?.dataset.lightingBackend === 'rc' &&
    document.querySelector('#touch-controls')?.dataset.mode === 'play', null, {timeout:90000});
  const stick = await page.locator('[data-touch-id=stick]').boundingBox();
  assert.ok(stick?.width && stick.height);
  const x=stick.x+stick.width/2, y=stick.y+stick.height/2;
  await page.evaluate(() => {
    const api = window.__GAME_API__;
    const { wizard, sim } = window.__MININOITA__;
    const rows = [], latency = [], stages = [], costs = [], pending = window.routeEvents, lastGpu = new Set();
    const source = sim.step;
    sim.step = function(...args) {
      const at = performance.now();
      try { return source.apply(this, args); } finally { costs.push(performance.now() - at); }
    };
    let start = null, startTick = 0, last = null, lastTick = null, quality = null;
    window.routeArmed = true;
    const armed = performance.now();
    function flushInput(tick, now) {
      for (let i=pending.length-1; i>=0; i--) if (tick > pending[i].tick) {
        const e = pending.splice(i,1)[0];
        latency.push({ event:e.event, tick, inputTick:e.tick, ms:now-e.stamp });
      }
    }
    window.routeResult = new Promise(resolve => {
      function frame(stamp) {
        const now = performance.now(), tick = sim.ticks;
        // Natural entry may render before the harness installs its first touch.
        if (start === null && pending.length) {
          start = now; startTick = tick; last = stamp; lastTick = tick; costs.length = 0;
          flushInput(tick,now);
        } else if (start !== null) {
          const gpu = api.getGpuMetrics(), perf = api.getPerformanceState();
          const tier = [perf.tier,perf.effectiveQuality].join('/');
          if (tier !== quality) { stages.push({ tick, tier }); quality = tier; }
          const seen = gpu && gpu.sampleFrame !== null && !lastGpu.has(gpu.sampleFrame);
          if (seen) lastGpu.add(gpu.sampleFrame);
          const p = wizard.player;
          rows.push({ tick, steps: tick - lastTick, x: +p.x.toFixed(3), y: +p.y.toFixed(3),
            rafMs: stamp - last, simMs: costs.reduce((a,b) => a+b,0), simSteps: costs.length,
            gpuFrame: seen ? gpu.sampleFrame : null, presentedFrame: gpu?.currentFrame,
            gpuMs: seen ? gpu.gpuTotalMs : null, traceMs: seen ? gpu.rcTraceMs : null,
            axis: wizard.input.touchAxis, held: document.querySelector('[data-touch-id=stick]').dataset.held,
            stun: p.stunTicks, disjoint: gpu?.disjointFrames, drops: gpu?.droppedFrames, tier,
            backend: document.getElementById('world').dataset.lightingBackend });
          costs.length = 0;
          if (tick > lastTick) flushInput(tick,now);
          if ((tick-startTick >= 140 && lastGpu.size >= 12 && latency.length >= 8) ||
              now-start > 110000 || rows.length >= 240) {
            sim.step = source;
            window.routeArmed = false;
            resolve({ rows, latency, stages, renderer:api.getRendererInfo(), state:api.getPerformanceState(),
              lifetimeGpu:api.getGpuMetrics(), world:[sim.world.width,sim.world.height],
              thermal:window.__DEBUG_METRICS__.thermalBackend, end:tick });
            return;
          }
          last = stamp; lastTick = tick;
        } else if (now-armed>30000) {
          sim.step = source; window.routeArmed=false; resolve(null); return;
        }
        requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
    });
  });
  await cdp.send('Input.dispatchTouchEvent', { type:'touchStart', touchPoints:[{x,y,id:1}] });
  await cdp.send('Input.dispatchTouchEvent', { type:'touchMove', touchPoints:[{x:x+44,y,id:1}] });
  let go = true;
  const pokes = (async () => {
    let k=0;
    while (go) {
      await new Promise(r => setTimeout(r, 380));
      if (!go) break;
      // Re-grip periodically. Tiny 1px moves alone can be coalesced by Chromium.
      if (++k%3===0) {
        await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
        await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]});
      }
      await cdp.send('Input.dispatchTouchEvent', {type:'touchMove',
        touchPoints:[{x:x+44+(k%2)*12,y,id:1}]});
    }
  })();
  const data = await page.evaluate(() => window.routeResult);
  go = false; await pokes;
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  assert.ok(data, 'no trusted touch input in foreground');
  function stats(xs) {
    xs = xs.filter(v => typeof v === 'number' && Number.isFinite(v)).sort((a,b) => a-b);
    const at = p => xs.length ? +xs[Math.ceil(xs.length*p)-1].toFixed(2) : null;
    return {n:xs.length,p50:at(.5),p95:at(.95)};
  }
  const r = data.rows, summary = {
    seed, mode, viewport:'915x412', dpr:2.625, path:'oil kit; same seed; joystick held right',
    heldMovingFrames:r.filter(q=>q.held==='true'&&q.axis>0&&q.steps>0).length,
    driver:data.renderer, thermal:data.thermal, stages:data.stages,
    begin:r[0]?.tick, end:data.end, startX:r[0]?.x, endX:r.at(-1)?.x,
    frames:stats(r.map(q=>q.rafMs)), stalls250:r.filter(q=>q.rafMs>=250).length,
    simBatchMs:stats(r.filter(q=>q.simSteps>0).map(q=>q.simMs)),
    gpuPassMs:stats(r.map(q=>q.gpuMs)), rcTraceMs:stats(r.map(q=>q.traceMs)),
    inputToNextAdvancingTickMs:stats(data.latency.map(q=>q.ms)),
    // Driver counters are lifetime totals; GPU timestamps are asynchronous, not additive with CPU wall time.
    lifetimeDisjoint:data.lifetimeGpu?.disjointFrames, lifetimeDrops:data.lifetimeGpu?.droppedFrames, errors,
  };
  await writeFile(output, JSON.stringify({summary, data},null,2)+'\n');
  console.log(JSON.stringify(summary));
  assert.deepEqual(errors,[]);
  assert.ok(data.thermal.nativeCalls>0,'TS-only distorted the release baseline');
  assert.ok(summary.end-summary.begin>=100 && r.length>=24 && summary.heldMovingFrames>=8, 'insufficient play');
  assert.ok(summary.inputToNextAdvancingTickMs.n>=6 && summary.gpuPassMs.n>=10, 'insufficient samples');
  assert.ok(Math.abs(summary.startX-summary.endX)>1,'input failed to move the player');
  assert.ok(r.every(q=>q.backend==='rc'), 'RC changed backends');
} finally {
  await browser?.close();
  await new Promise(resolve=>srv.httpServer.close(resolve));
}
