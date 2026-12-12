const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const root = process.env.MININOITA_TEST_BUILD || path.resolve(__dirname, '../.test-build');
const load = name => require(path.join(root, name));
const { ChunkGrid } = load('core/ChunkGrid');
const { SimulationEngine } = load('core/SimulationEngine');
const M = load('core/materials');

test('64px residency sleeps after 90 ticks; a pixel wakes exactly its clipped Moore ring', () => {
  const c = new ChunkGrid(257, 257);
  assert.equal(c.activeChunks, 25);
  for (let t = 0; t < 89; t++) c.advance();
  assert.equal(c.sleepingChunkRatio, 0);
  c.advance();
  assert.equal(c.sleepingChunkRatio, 1);
  c.wakePixel(128, 128);
  c.wakePixel(129, 129);
  assert.equal(c.activeChunks, 9);
  for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) {
    assert.equal(c.isAwake(x * 64, y * 64), x >= 1 && x <= 3 && y >= 1 && y <= 3);
  }
  for (let t = 0; t < 90; t++) c.advance();
  c.wakePixel(256, 256);
  assert.equal(c.activeChunks, 4);
});

test('brush wakes a dormant sand column; cross-boundary transport matches always-awake simulation', () => {
  const simulate = enabled => {
    const s = new SimulationEngine(72, 90);
    s.chunks.enabled = enabled;
    for (let i = 0; i < 92; i++) s.step();
    if (enabled) assert.equal(s.chunks.sleepingChunkRatio, 1);
    s.brush(36, 60, 2, M.SAND);
    const start = s.world.mat.reduce((n, m) => n + (m === M.SAND), 0);
    assert.ok(start > 0);
    for (let i = 0; i < 50; i++) s.step();
    assert.equal(s.world.mat.subarray(72 * 64).reduce((n, m) => n + (m === M.SAND), 0), start);
    return s.world.mat;
  };
  assert.deepEqual(simulate(true), simulate(false));
});

test('lower particle admission limit preserves existing debris and rejects without consuming source pixels', () => {
  const { world: w, particles: p } = new SimulationEngine(32, 32);
  const source = 12 * 32 + 12;
  w.set(12, 12, M.STONE);
  w.set(13, 12, M.ICE);
  assert.equal(p.lift(source, 1, 1), true);
  p.setBudget(0);
  assert.equal(p.count, 1);
  assert.equal(p.lift(source + 1, 1, 0), false);
  assert.equal(w.mat[source + 1], M.ICE);
  p.setBudget(2);
  assert.equal(p.lift(source + 1, 1, 0), true);
  assert.equal(p.count, 2);
});

test('governor uses sustained pressure, recovery hysteresis and manual overrides', () => {
  const { AdaptiveGovernor } = load('game/AdaptiveGovernor');
  const g = new AdaptiveGovernor('discrete');
  const drive = (n, cpu, gpu) => { while (n-- > 0) g.observe(cpu, gpu); };
  assert.equal(g.tier, 0);
  drive(1, 75, null);
  assert.equal(g.tier, 0);
  drive(600, 10, 40);
  assert.equal(g.tier, 2);
  drive(1, 10, null);
  assert.equal(g.tier, 2);
  drive(1400, 10, NaN);
  assert.equal(g.tier, 0);
  g.setMode('highest');
  drive(600, 40, 45);
  assert.equal(g.tier, 0);
  g.setMode('eco');
  drive(1400, 10, null);
  assert.ok(g.tier >= 1);
});

test('four 64px parity passes have disjoint ownership and exactly reproduce scalar stencil', () => {
  const { buildStencil, pressureCoefficient } = load('physics/StencilKernel');
  const width = 51, height = 37, n = width * height;
  const mask = Uint8Array.from({ length: n }, (_, i) => ((i * 17 + (i / width | 0)) % 7 === 0 ? 1 : 0));
  const seen = new Uint8Array(n);
  for (let color = 0; color < 4; color++) {
    const dst = new Float32Array(n).fill(NaN);
    buildStencil(mask, width, height, dst, color);
    for (let i = 0; i < n; i++) {
      if (Number.isNaN(dst[i])) continue;
      assert.equal(seen[i]++, 0, 'same solver cell written in two passes');
      assert.equal(dst[i], Math.fround(pressureCoefficient(mask, i, width)));
    }
  }
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const interior = x > 0 && x < width - 1 && y > 0 && y < height - 1;
    assert.equal(seen[y * width + x], interior ? 1 : 0);
  }
});

test('no Worker and blocked Worker creation both produce current synchronous pressure data', () => {
  const { PressureStencil } = load('physics/PressureStencil');
  const { pressureCoefficient } = load('physics/StencilKernel');
  const width = 34, height = 19;
  for (const factory of [() => null, () => { throw Error('workers disabled'); }]) {
    const stencil = new PressureStencil(width, height, factory);
    const mask = new Uint8Array(width * height);
    for (let revision = 1; revision <= 2; revision++) {
      mask.fill(0);
      mask.fill(1, width * revision, width * (revision + 1));
      stencil.refresh(mask, revision);
      assert.ok(stencil.ready(revision));
      for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
        const i = y * width + x;
        assert.equal(stencil.values[i], Math.fround(pressureCoefficient(mask, i, width)));
      }
    }
    stencil.dispose();
  }
});

test('late Worker result cannot replace the stencil for a newer geometry revision', () => {
  const { PressureStencil } = load('physics/PressureStencil');
  const { buildStencil } = load('physics/StencilKernel');
  let pending;
  const worker = {
    postMessage(job) { pending = structuredClone(job); },
    terminate() {},
    flush() {
      const j = pending;
      for (let c = 0; c < 4; c++) buildStencil(j.mask, j.w, j.h, j.out, c);
      this.onmessage({ data: j });
    },
  };
  const stencil = new PressureStencil(32, 24, () => worker);
  const mask = new Uint8Array(32 * 24);
  stencil.refresh(mask, 1);
  mask[100] = 1;
  stencil.refresh(mask, 2);
  worker.flush();
  assert.equal(stencil.ready(1), false);
  assert.equal(stencil.ready(2), false);
  stencil.refresh(mask, 2);
  worker.flush();
  assert.ok(stencil.ready(2));
  assert.equal(stencil.values[100], 0);
  assert.equal(stencil.values[101], Math.fround(1 / 3));
  stencil.dispose();
});
