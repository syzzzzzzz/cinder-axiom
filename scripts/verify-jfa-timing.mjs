// Repeatable fixed-geometry JFA ON/OFF diagnostic. Uses the same async GPU query ring as the F1 HUD.
// Rebuild SDF each frame as if a material changed. Pixels, camera, backend and GI state are fixed.
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('../', import.meta.url));
const out = process.argv[2] || root + '/artifacts/7b-jfa-timing.json';
const software = process.env.MININOITA_SWIFTSHADER === '1';
let server, browser;
try {
  server = await createServer({ root, logLevel: 'error', server: { host: '127.0.0.1', port: 0, hmr: false } });
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--enable-webgl', ...(software ? ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] : [])] });
  const page = await browser.newPage();
  // Isolated same-origin document avoids a second game's rAF competing with the measured canvas.
  await page.route('**/__jfa_fixture', r => r.fulfill({ contentType: 'text/html', body:'<!doctype html><body></body>' }));
  await page.goto('http://127.0.0.1:' + server.httpServer.address().port + '/__jfa_fixture');
  const result = await page.evaluate(async () => {
    const { WebGLRenderer } = await import('/src/render/WebGLRenderer.ts');
    const { LightField } = await import('/src/render/LightField.ts');
    const w = 224, h = 128, nFrames = 12;
    const field = new LightField(null, null);
    field.resize(w, h);
    for (let y = 0; y < h; ++y) for (let x = 0; x < w; ++x) {
      const k = 4 * (y*w + x);
      field.albedo.set([97,105,120,255], k);
      if (y < 2 || y >= h-2 || (x === 141 && y > 35)) field.meta[k+3] = 255;
      if (x >= 80 && x <= 90 && y > 70) field.meta[k+3] = 75;
      if (x === 31 && y > 25 && y < 48) field.meta.set([255,140,50,0], k);
    }
    const stats = seq => {
      const s = seq.filter(Number.isFinite).sort((a,b) => a-b);
      return { n:s.length, median:s.length ? s[Math.floor(s.length / 2)] : null, raw:s };
    };
    const nextFrame = () => new Promise(r => requestAnimationFrame(r));
    const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
    document.body.append(canvas);
    const renderer = new WebGLRenderer(canvas, field, document.createElement('p'));
    const identity = renderer.getRendererInfo();
    const supported = renderer.getGpuMetrics().gpuTimingSupported;
    const results = { driver:identity, gpuTimingSupported:supported, jfaAvailable:renderer.jfaAvailable,
      actualBackend:'rc', viewport:[w,h], warmupFrames:3, measuredFramesPerSetting:nFrames,
      sameMeta:true, rebuildSdfEveryFrame:true, modeOrder:['off','on'], modes:{} };
    if (!renderer.jfaAvailable) throw Error('JFA unavailable on this renderer');
    renderer.backend = 'rc'; renderer.multiBounceGI = false;
    const draw = async () => {
      const now = await nextFrame();
      renderer.upload(true);
      renderer.draw(now, { mode:0, ambient:0, rays:24, heat:false }, false);
      if (canvas.dataset.lightingBackend !== 'rc') throw Error('Expected actual RC backend');
      const issued = renderer.getGpuMetrics();
      if (!supported) return { cpu:issued.cpuSubmitMs, row:null };
      // Backpressure in this isolated diagnostic only: do not queue the next sample
      // while the prior work is pending. Never spin-wait or block a WebGL call.
      const until = performance.now()+12000;
      while (performance.now()<until) {
        await nextFrame(); renderer.pollGpuFrame();
        const sample = renderer.drainGpuSamples().find(x => x.sampleFrame === issued.currentFrame);
        if (sample) return { cpu:issued.cpuSubmitMs, row:sample };
        if (renderer.getGpuMetrics().disjointFrames>issued.disjointFrames) break;
      }
      return { cpu:issued.cpuSubmitMs, row:null };
    };
    try {
      for (const enabled of [false,true]) {
        renderer.jfaAcceleration = enabled;
        for (let f=0; f<3; ++f) await draw();
        const cpu=[], samples=[];
        for (let f=0; f<nFrames; ++f) {
          const {cpu:ms,row} = await draw();
          cpu.push(ms);
          if (row && row.mode==='rc') samples.push(row);
        }
        results.modes[enabled?'on':'off'] = { cpuSubmitMs:stats(cpu),
          ...Object.fromEntries(['jfaSdfMs','rcTraceMs','rcMergeMs','rcResolveMs','gpuTotalMs']
            .map(key=>[key, stats(samples.map(s=>s[key]))])) };
      }
    } finally { renderer.dispose(); }
    return results;
  });
  if (software) assert.equal(result.driver.hardwareAccelerated, false);
  if (result.gpuTimingSupported) {
    assert.ok(result.modes.on.jfaSdfMs.n && result.modes.off.rcTraceMs.n);
    assert.equal(result.modes.off.jfaSdfMs.n, 0);
  }
  await writeFile(out, JSON.stringify(result,null,2)+'\n');
  console.log(JSON.stringify({driver:result.driver, supported:result.gpuTimingSupported,
    off:result.modes.off.gpuTotalMs.median, on:result.modes.on.gpuTotalMs.median, sdf:result.modes.on.jfaSdfMs.median}));
} finally {
  try { await browser?.close(); } finally { await server?.close(); }
}
