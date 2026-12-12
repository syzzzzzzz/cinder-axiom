// All variants use the production simulation directly. Hashes and assertions are outside timing.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { cpus } = require('node:os');
const { createHash } = require('node:crypto');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { selectThermalKernel } = require('../.test-build/physics/WasmThermal');
const { seedSteadyStress, stepSteadyStress } = require('../.test-build/ui/SteadyStress');
const { generateMacroTower } = require('../.test-build/gameplay/MacroTower');
const { configureDepthGradient } = require('../.test-build/gameplay/BiomeClimate');
const { WATER } = require('../.test-build/core/materials');

const binaries = {};
for (const m of ['scalar','simd']) binaries['wasm-' + m] = readFileSync('crates/thermal/target/thermal-' + m + '.wasm');
const seed = 'PHASE13-FLUX-61798EE';
const modes = ['ts-default','ts','wasm-scalar','wasm-simd'];
const cases = [
  { name:'furnace', width:480, height:270, warm:60, samples:180, trials:3 },
  { name:'sparse', width:480, height:270, warm:60, samples:180, trials:3 },
  { name:'FROZEN_VAULT', width:1600, height:960, warm:24, samples:100, trials:1 },
];
function stats(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a,b) => a-b);
  const q = p => Number(sorted[Math.ceil(p*sorted.length)-1].toFixed(5));
  return { count:sorted.length, p50:q(.5), p75:q(.75), p95:q(.95), p99:q(.99) };
}

function setup(scene,mode) {
  const { name, width, height } = scene;
  const sim = new SimulationEngine(width,height);
  if (name === 'furnace') seedSteadyStress(sim.world);
  if (name === 'FROZEN_VAULT') {
    const layout = generateMacroTower(sim,seed,3,name,[],false);
    configureDepthGradient(sim,3,name);
    const x = Math.max(0,layout.spawn.x-240), y = Math.max(0,layout.spawn.y-135);
    sim.setActiveWindow(x,y,x+479,y+269);
  }
  sim.chemistry.resetSeed(0x142857);
  sim.explosions.setSeed(0xa9b7);
  sim.dirty.curr.rect(0,0,width-1,height-1);
  const backend = mode === 'ts-default' ? null : selectThermalKernel(sim.world,mode,binaries[mode]);
  assert.ok(!backend?.reason, backend?.reason);
  return { sim, backend };
}
function tick(sim,name,t) {
  if (name === 'furnace') stepSteadyStress(sim,t);
  if (name === 'sparse' && t%14 === 0) { sim.world.set(22,32,WATER); sim.dirty.paint(22,32); }
  sim.step();
}
function fieldHash(sim) {
  const hash = createHash('sha256');
  for (const group of [sim.world,sim.dirty.curr,sim.thermal.active,sim.airflow,sim.atmosphere,sim.particles]) {
    for (const a of Object.values(group)) {
      if (ArrayBuffer.isView(a)) hash.update(Buffer.from(a.buffer,a.byteOffset,a.byteLength));
    }
  }
  return hash.digest('hex');
}
function run(scene,mode,trial) {
  const { sim, backend } = setup(scene,mode), {name,warm,samples} = scene;
  const start = performance.now(); tick(sim,name,0);
  const firstStepMs = performance.now()-start;
  for (let i = 1; i<warm; i++) tick(sim,name,i);
  const initial = backend && { ...backend.stats }, full=[],pure=[],prep=[],commit=[],cells=[],tiles=[];
  for (let i=warm; i<warm+samples; i++) {
    const s=backend?.stats, kernel=s?.kernelMs, preparation=s?.preparationMs, output=s?.commitMs;
    const calls = s && s.nativeCalls + s.tsCalls;
    const begin = performance.now();
    tick(sim,name,i);
    full.push(performance.now()-begin);
    if (s && s.nativeCalls + s.tsCalls > calls) {
      pure.push(s.kernelMs-kernel);
      if (s.nativeCalls > 0) {
        prep.push(s.preparationMs-preparation);
        commit.push(s.commitMs-output);
      }
    }
    cells.push(sim.thermal.visitedCells);
    tiles.push(sim.thermal.work.count);
  }
  const delta = key => backend ? backend.stats[key]-initial[key] : null;
  if (mode.startsWith('wasm')) {
    assert.equal(backend.effective,mode);
    assert.equal(backend.stats.failures,0);
    assert.equal(delta('tsCalls'),0);
    assert.ok(delta('nativeCalls') > 0);
  }
  const row = {
    name, mode, trial, effective:backend?.effective ?? 'ts', firstStepMs,
    setupMs:backend?.stats.setupMs ?? 0, arenaBytes:backend?.stats.arenaBytes ?? 0,
    nativeCalls:delta('nativeCalls'), tsCalls:delta('tsCalls'), copyInBytes:delta('copyInBytes'),
    copyOutBytes:delta('copyOutBytes'), metalFaceLabels:delta('faceEvents'),
    fullMs:stats(full), pureMs:stats(pure), prepMs:stats(prep), commitMs:stats(commit),
    cells:stats(cells), tiles:stats(tiles), finalFieldSHA256:fieldHash(sim),
  };
  return { row, full, pure };
}
console.log(JSON.stringify({ node:process.version, cpu:cpus()[0].model, platform:process.platform, seed, cases,
  renderer:null, units:'ms', excludes:'render, sound, actors; TS default has no inner timers',
  full:'production CPU SimulationEngine.step + identical preset input, cadence=1', times:'nearest-rank',
  thermal:'only called steps counted for kernel/prep/commit; commit includes dispatch of ordered metal flux' }));
for (const scene of cases) {
  const groups = Object.fromEntries(modes.map(m => [m,{full:[],pure:[]}]));
  let gold;
  for (let trial=0; trial<scene.trials; trial++) for (let j=0; j<modes.length; j++) {
    const mode = modes[(j+trial)%modes.length], result = run(scene,mode,trial);
    if (!gold) gold = result.row.finalFieldSHA256;
    assert.equal(result.row.finalFieldSHA256,gold,scene.name + ' ' + mode);
    console.log(JSON.stringify(result.row));
    groups[mode].full.push(...result.full);
    groups[mode].pure.push(...result.pure);
  }
  console.log(JSON.stringify({ summary:scene.name, parity:true,
    modes:modes.map(mode=>({ mode, fullMs:stats(groups[mode].full), pureMs:stats(groups[mode].pure) })) }));
}
