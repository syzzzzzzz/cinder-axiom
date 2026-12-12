// Build with scripts/phase13-wasm-build.sh, then tsc -p tsconfig.test.json and node tests/setup.cjs.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { createHash } = require('node:crypto');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { Rects } = require('../.test-build/core/DirtyChunkManager');
const { selectThermalKernel, thermalArena } = require('../.test-build/physics/WasmThermal');
const { configureDepthGradient } = require('../.test-build/gameplay/BiomeClimate');
const M = require('../.test-build/core/materials');
const { seedSteadyStress, stepSteadyStress } = require('../.test-build/ui/SteadyStress');

const modes = ['wasm-scalar', 'wasm-simd'];
const modules = Object.fromEntries(modes.map(mode =>
  [mode, readFileSync('crates/thermal/target/thermal-' + mode.slice(5) + '.wasm')]));
const bytesOf = typed => Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength);
const stride = M.MATERIAL_COUNT;
const k = Float32Array.from({ length: stride * stride }, (_, i) => ((i * 2137) % 239 + 1) / 1000);

function fields(root) {
  const seen = new Map(), fields = new Map();
  function visit(item, path) {
    if (path === 'sim.phaseMs' || typeof item === 'function') return;
    if (!item || typeof item !== 'object') return fields.set(path, item);
    if (seen.has(item)) return fields.set(path, '@' + seen.get(item));
    seen.set(item, path);
    if (ArrayBuffer.isView(item)) return fields.set(path, bytesOf(item));
    if (item instanceof Map || item instanceof Set) return visit([...item], path + '.entries');
    for (const name of Object.keys(item)) visit(item[name], path + '.' + name);
  }
  visit(root, 'sim');
  return fields;
}

function compare(control, other, label) {
  const actual = fields(other);
  assert.equal(actual.size, control.size);
  for (const [path, value] of control) {
    const rhs = actual.get(path);
    if (Buffer.isBuffer(value)) {
      assert.ok(Buffer.isBuffer(rhs) && value.equals(rhs), label + ' differed at ' + path);
    } else {
      assert.ok(actual.has(path) && Object.is(value, rhs), label + ' differed at ' + path);
    }
  }
}

// Oracle enumerates cells by tile, but decides face occupancy from an independent bitmap, not Rects seams.
function oracle(w, r) {
  const out = Float32Array.from(w.tempNext), bitmap = new Uint8Array(w.size), cells = [], events = [];
  for (let c = 0; c < r.x1.length; c++) {
    if (r.x1[c] === -1) continue;
    for (let y = r.y0[c]; y <= r.y1[c]; y++) for (let x = r.x0[c]; x <= r.x1[c]; x++) {
      const i = y*w.width+x;
      bitmap[i] = 1;
      cells.push(i);
    }
  }
  const temperature = i => w.temp[i] + w.tempFraction[i];
  for (const i of cells) {
    let q = 0;
    for (const j of [i % w.width === w.width - 1 ? -1 : i + 1, i + w.width]) {
      if (!bitmap[j]) continue;
      const gradient = temperature(j) - temperature(i);
      if (Math.abs(gradient) <= .125) continue;
      const face = gradient * k[w.mat[i] * stride + w.mat[j]];
      if (w.mat[i] === M.METAL || w.mat[j] === M.METAL) events.push([i, j, face]);
      out[j] -= face;
      q += face;
    }
    out[i] += q;
  }
  return { out, events };
}

function residentLanes(mode) {
  const w = new SimulationEngine(480, 270).world, r = new Rects(w.width, w.height);
  w.mat[0] = M.METAL; w.temp[0] = 310; w.tempFraction[0] = -.25; w.tempNext[0] = 7;
  const b = selectThermalKernel(w, mode, modules[mode]);
  const a = thermalArena(w);
  assert.ok(a, b.reason);
  const memory = a.memory.buffer;
  assert.equal(a.mat[0], M.METAL); assert.equal(a.temp[0], 310);
  assert.equal(a.frac[0], -.25); assert.equal(a.delta[0], 7);
  r.rect(0, 0, 18, 2);
  const run = () => b.tryFlux(w, r, k, undefined, 0, 0, w.width-1, w.height-1);
  for (let i = 0; i < 8; i++) {
    w.temp[i] += i;
    assert.ok(run(), b.reason);
    assert.equal(a.memory.buffer, memory, 'no growth or detach');
    for (const lane of [w.mat, w.temp, w.tempFraction, w.tempNext]) assert.equal(lane.buffer, memory);
    assert.equal(a.temp[i], w.temp[i]);
  }
  assert.equal(b.stats.copyOutBytes, 0);
  assert.equal(b.stats.copyInBytes, k.byteLength + 8 * (16 + 8 * r.x0.length));
  assert.ok(b.stats.ownershipBytes >= 11 * w.size);
  const delta = w.tempNext.slice();
  w.mat[2 * w.width + 18] = 255;
  assert.equal(run(), false);
  assert.match(b.reason, /descriptor: -7/);
  assert.deepEqual(w.tempNext, delta);
  w.mat[2 * w.width + 18] = 0;
  const fresh = selectThermalKernel(w, mode, modules[mode]);
  assert.ok(thermalArena(w));
  w.resize(480, 270);
  assert.equal(thermalArena(w), undefined, 'even same-size realloc invalidates all prior views');
  assert.equal(fresh.tryFlux(w, r, k, undefined, 0, 0, w.width-1, w.height-1), false);
  assert.match(fresh.reason, /stale thermal arena/);
  assert.equal(memory.byteLength, b.stats.arenaBytes);
  console.log(JSON.stringify({ mode, residentLanes:4, ownershipBytes:b.stats.ownershipBytes,
    perStepRectAndBoundsBytes:16 + 8 * r.x0.length, copyOutBytes:0, staleArenaRejected:true }));
}

function packetOracle(mode) {
  const make = () => new SimulationEngine(192, 176).world;
  const a = make(), b = make(), pos = [61, 3021, a.size-1];
  const names = ['mat','flags','life','moisture','acidStrength','flowDir','temp','tempFraction',
    'phaseHeat','colorRGBA','burn','charge','lightMetaRGBA'];
  for (let k=0;k<names.length;k++) pos.forEach((i,j) => {
    a[names[k]][i] = b[names[k]][i] = (j+1)*(k+2)-48;
  });
  const backend = selectThermalKernel(b,mode,modules[mode]);
  for(let i=0;i<511;i++){
    const left=pos[i%3],right=pos[(i+1)%3];
    a.swap(left,right);b.swap(left,right);
  }
  assert.equal(backend.stats.packetSwaps,511);
  for(const name of names)assert.deepEqual(bytesOf(b[name]),bytesOf(a[name]),name);
  assert.equal(b.bgColorRGBA.buffer === b.mat.buffer,false);
  const r=new Rects(b.width,b.height), sparse=selectThermalKernel(b,mode,modules[mode],true);
  r.rect(0,0,1,1);
  assert.equal(sparse.tryFlux(b,r,k,undefined,0,0,b.width-1,b.height-1),false);
  assert.equal(sparse.stats.sparseBypass,1);
  assert.equal(sparse.stats.copyInBytes,0);
  console.log(JSON.stringify({mode,nativePacketSwaps:511,transportedLanes:names.length,sparseCopyInBytes:0,
    packetOracleBitExact:true}));
}

function differential(mode) {
  const s = new SimulationEngine(83, 49), w = s.world, r = new Rects(w.width, w.height);
  const backend = selectThermalKernel(w, mode, modules[mode]);
  let state = 0x5eeddada;
  const rand = () => state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  const seen = new Set();
  let eventCount = 0;
  for (let trial = 0; trial < 64; trial++) {
    r.clear();
    const l = trial % 7, t = trial % 4, right = w.width - 1 - trial % 6, bottom = w.height - 1 - trial % 8;
    for (let i = 0; i < w.size; i++) {
      w.mat[i] = i % 9 === 0 ? M.METAL : rand() % stride;
      seen.add(w.mat[i]);
      w.temp[i] = trial % 3 === 0 ? 20 : rand() % 2400 - 270;
      w.tempFraction[i] = trial % 3 === 0 ? (i % 4) * .125 : rand() / 2**32 - .5;
      w.tempNext[i] = rand() / 2**32 - .5;
    }
    if (trial % 4 === 0) r.rect(l, t, right, bottom);
    else for (let j = 0; j < 9; j++) {
      const x = l + rand() % (right-l+1), y = t + rand() % (bottom-t+1);
      r.rect(x, y, Math.min(right, x+rand()%20), Math.min(bottom, y+rand()%23));
    }
    const gold = oracle(w, r), events = [];
    assert.ok(backend.tryFlux(w,r,k,{ flux: (...args) => events.push(args) },l,t,right,bottom), backend.reason);
    assert.deepEqual(bytesOf(w.tempNext), bytesOf(gold.out));
    assert.deepEqual(events, gold.events);
    eventCount += events.length;
  }
  assert.equal(seen.size, stride);
  assert.ok(eventCount > 0);
  const backup = w.tempNext.slice();
  r.x0[0] = -1; r.x1[0] = 1;
  assert.equal(backend.tryFlux(w,r,k,undefined,0,0,w.width-1,w.height-1), false);
  assert.match(backend.reason, /descriptor: -8/);
  assert.deepEqual(w.tempNext, backup);
  assert.equal(backend.effective, 'ts');
  for (const module of [modules[modes.find(m => m !== mode)], Uint8Array.of(0, 1, 2)]) {
    const bad = selectThermalKernel(w,mode,module);
    assert.equal(bad.effective, 'ts'); assert.equal(bad.stats.failures, 1);
  }
  console.log(JSON.stringify({ mode, independentOracleTrials:64, materialIds:seen.size, orderedFluxEvents:eventCount,
    bitExactOutput:true, rejectedBoundsWithoutCommit:true, invalidModuleAndVariantFallback:true }));
}

function scene(mode) {
  const sim = new SimulationEngine(97, 65);
  sim.chemistry.resetSeed(0x142857);
  sim.explosions.setSeed(0xa9b7);
  seedSteadyStress(sim.world);
  configureDepthGradient(sim, 3, 'FROZEN_VAULT');
  sim.dirty.curr.rect(0,0,96,64);
  sim.thermal.enhancedMetal = true;
  const backend = selectThermalKernel(sim.world, mode, modules[mode]);
  return { sim, backend };
}

for (const mode of modes) {
  const binary = modules[mode];
  assert.ok(WebAssembly.validate(binary));
  const api = new WebAssembly.Instance(new WebAssembly.Module(binary)).exports;
  assert.equal(api.abi_version(),2);
  assert.equal(api.variant(),Number(mode === 'wasm-simd'));
  assert.equal(api.flux(1), -1);
  assert.equal(api.flux(api.arena_base()), -2);
  residentLanes(mode);
  packetOracle(mode);
  differential(mode);
}
const branches = ['ts', ...modes].map(scene);
let comparisons = 0, last;
for (let tick = 1; tick <= 1000; tick++) {
  for (const { sim } of branches) {
    if (tick === 351) sim.setFieldCadence(2);
    if (tick === 651) sim.setFieldCadence(1);
    stepSteadyStress(sim,tick-1);
    sim.step();
  }
  last = fields(branches[0].sim);
  for (const { sim, backend } of branches.slice(1)) {
    compare(last, sim, backend.mode + ' tick ' + tick);
    comparisons += last.size;
  }
}
const digest = createHash('sha256');
for (const [name, value] of last) {
  digest.update(name + '\0');
  digest.update(Buffer.isBuffer(value) ? value : String(value));
}
for (const { backend } of branches.slice(1)) {
  assert.equal(backend.stats.tsCalls, 0);
  assert.equal(backend.stats.nativeCalls, branches[0].backend.stats.tsCalls);
  assert.equal(backend.stats.failures, 0);
  assert.ok(backend.stats.airTiles > 0);
}
console.log(JSON.stringify({
  node:process.version, ticks:1000, dimensions:[97,65], scenes:'steady furnace + depth gradient + cadence 1/2/1',
  comparisons, fieldsAtLastTick:last.size, typedLanes:[...last.values()].filter(Buffer.isBuffer).length,
  oracleFieldDigest:digest.digest('hex'), exact:true, excluded:'phaseMs, functions, WeakMap backend state',
  modes: branches.map(({backend:b}) => ({ mode:b.mode, native:b.stats.nativeCalls, ts:b.stats.tsCalls,
    failures:b.stats.failures, metalFaceLabels:b.stats.faceEvents, nativeAirTiles:b.stats.airTiles,
    nativeAirCells:b.stats.airCells })),
}));
