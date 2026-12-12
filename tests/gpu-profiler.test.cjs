const test = require('node:test');
const assert = require('node:assert/strict');
const { GpuProfiler, identifyRenderer } = require('../.test-build/render/GpuProfiler');

function mock({ timers = true, renderer = 'Intel(R) UHD Graphics', vendor = 'Intel Inc.' } = {}) {
  let id = 0;
  return {
    QUERY_RESULT_AVAILABLE: 1, QUERY_RESULT: 2, current: null,
    available: true, disjoint: false, checks: 0, reads: 0, created: 0, deleted: 0,
    getExtension(key) {
      if (key.startsWith('EXT_disjoint')) return timers ? { TIME_ELAPSED_EXT: 3, GPU_DISJOINT_EXT: 4 } : null;
      return renderer === null ? null : { UNMASKED_RENDERER_WEBGL: 5, UNMASKED_VENDOR_WEBGL: 6 };
    },
    getParameter(key) { return key === 4 ? this.disjoint : key === 5 ? renderer : vendor; },
    createQuery() { this.created++; return { id: ++id }; },
    deleteQuery() { this.deleted++; },
    beginQuery(target, query) { assert.equal(this.current, null, 'no nested TIME_ELAPSED'); this.current = query; },
    endQuery() { assert.ok(this.current); this.current = null; },
    getQueryParameter(q, param) {
      if (param === 1) { this.checks++; return this.available; }
      assert.ok(this.available, 'never block on unfinished queries');
      this.reads++;
      return q.id * 1000000;
    },
  };
}
function frame(timer, passes, mode = 'rc') {
  timer.beginFrame(mode);
  for (const pass of passes) timer.stage(pass);
  timer.endFrame();
}
test('GPU: five-frame deferred read, aggregates interleaved non-nested passes, and drains once', () => {
  const gl = mock(), timer = new GpuProfiler(gl);
  frame(timer, ['rcTraceMs', 'rcMergeMs', 'rcTraceMs', 'rcResolveMs', 'bloomCompositeMs']);
  for (let i = 0; i < 4; i++) timer.poll();
  assert.equal(gl.checks, 0);
  assert.equal(timer.snapshot().gpuTotalMs, null);
  gl.available = false;
  timer.poll();
  assert.ok(gl.checks > 0);
  assert.equal(gl.reads, 0);
  gl.available = true;
  timer.poll();
  const metrics = timer.snapshot();
  assert.equal(metrics.rcTraceMs, 4);
  assert.equal(metrics.rcMergeMs, 2);
  assert.equal(metrics.rcResolveMs, 4);
  assert.equal(metrics.bloomCompositeMs, 5);
  assert.equal(metrics.gpuTotalMs, 15);
  assert.equal(metrics.jfaSdfMs, null);
  assert.equal(metrics.legacyMs, null);
  assert.equal(metrics.validSampleRate, 1);
  assert.ok(metrics.cpuSubmitMs >= 0);
  assert.equal(timer.drain()[0].sampleFrame, 1);
  assert.deepEqual(timer.drain(), []);
});
test('GPU: disjoint invalidates pending elapsed queries and starts a clean generation', () => {
  const gl = mock(), timer = new GpuProfiler(gl);
  for (let i = 0; i < 4; i++) frame(timer, ['legacyMs'], 'legacy');
  gl.disjoint = true;
  frame(timer, ['rcTraceMs']);
  assert.equal(timer.snapshot().disjointFrames, 5);
  assert.equal(timer.snapshot().gpuTotalMs, null);
  assert.equal(gl.deleted, 4);
  gl.disjoint = false;
  frame(timer, ['bloomCompositeMs'], 'split');
  for (let i = 0; i < 5; i++) timer.poll();
  assert.equal(timer.snapshot().mode, 'split');
  assert.equal(timer.snapshot().validSampleRate, 1 / 6);
  assert.equal(gl.reads, 1);
  timer.dispose(true);
  assert.equal(timer.snapshot().gpuTimingSupported, false);
  assert.equal(timer.snapshot().gpuTotalMs, null);
  assert.equal(gl.deleted, 4, 'lost context already owns deletion');
});
test('GPU: bounded pending query pool drops samples under backpressure, not simulated frames', () => {
  const gl = mock(), timer = new GpuProfiler(gl);
  gl.available = false;
  for (let n = 0; n < 100; n++) frame(timer, ['legacyMs', 'bloomCompositeMs'], 'legacy');
  assert.equal(gl.reads, 0);
  assert.equal(gl.created, 24);
  assert.equal(timer.snapshot().droppedFrames, 88);
  gl.available = true;
  timer.poll();
  assert.equal(timer.snapshot().validFrames, 12);
  timer.dispose();
  assert.equal(gl.deleted, gl.created);
});
test('GPU: unsupported extension keeps CPU time separate; renderer identification is conservative', () => {
  const gl = mock({ timers: false }), timer = new GpuProfiler(gl);
  frame(timer, ['legacyMs'], 'legacy');
  const m = timer.snapshot();
  assert.equal(m.gpuTimingSupported, false);
  assert.equal(m.gpuTotalMs, null);
  assert.equal(gl.created, 0);
  assert.ok(m.cpuSubmitMs >= 0);
  for (const renderer of ['ANGLE Vulkan SwiftShader', 'llvmpipe', 'Software', 'Vulkan CPU', 'D3D WARP']) {
    assert.equal(identifyRenderer(mock({ renderer })).hardwareAccelerated, false, renderer);
  }
  assert.equal(identifyRenderer(gl).hardwareAccelerated, true);
  assert.equal(identifyRenderer(mock({ renderer: 'unknown' })).hardwareAccelerated, null);
  assert.equal(identifyRenderer(mock({ renderer: null })).unmaskedRenderer, null);
});
test('GPU: multiple synchronous debug draws or polls cannot accelerate the five-display-frame delay', () => {
  const gl = mock(), timer = new GpuProfiler(gl);
  timer.beginFrame('rc', 10);
  timer.stage('rcResolveMs');
  timer.endFrame();
  for (let i = 0; i < 99; i++) timer.poll(10);
  assert.equal(gl.checks, 0);
  assert.equal(timer.snapshot().currentFrame, 1);
  for (let t = 11; t <= 14; t++) timer.poll(t);
  assert.equal(gl.reads, 0);
  timer.poll(15);
  assert.equal(gl.reads, 1);
});

test('GPU: JFA preparation is timed separately and a reused distance field reports no JFA pass', () => {
  const timer = new GpuProfiler(mock());
  frame(timer, ['jfaSdfMs', 'rcTraceMs', 'rcMergeMs']);
  frame(timer, ['rcTraceMs', 'rcMergeMs']);
  for (let i = 0; i < 5; i++) timer.poll();
  const [rebuilt, cached] = timer.drain();
  assert.equal(rebuilt.jfaSdfMs, 1);
  assert.equal(rebuilt.gpuTotalMs, rebuilt.jfaSdfMs + rebuilt.rcTraceMs + rebuilt.rcMergeMs);
  assert.equal(cached.jfaSdfMs, null);
  assert.equal(cached.gpuTotalMs, cached.rcTraceMs + cached.rcMergeMs);
});
