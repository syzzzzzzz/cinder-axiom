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
const modes = ['ts','wasm-scalar','wasm-simd'];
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
  const auto = process.env.PHASE13_BENCH_AUTO === '1';
  const backend = selectThermalKernel(sim.world,mode,binaries[mode],auto);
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
const { stepProfiles, StepProfile } = require('../.test-build/core/StepProfile');
const { GameStructures } = require('../.test-build/game/GameStructures');
function run(scene, mode, trial) {
  const { sim, backend } = setup(scene,mode);
  const { name, warm, samples } = scene;
  const structures = new GameStructures(sim);
  structures.bind(true);
  const probe = new StepProfile();
  stepProfiles.set(sim.world,probe);
  stepProfiles.set(sim.airflow,probe);
  const series = {}, shares = {};
  let pressure = 0, flow = 0;
  function probeMethod(target, key, add) {
    const original = target[key];
    target[key] = function(...args) {
      const t = performance.now();
      const result = original.apply(this,args);
      add(performance.now()-t);
      return result;
    };
  }
  probeMethod(sim.airflow,'step',ms => flow += ms);
  probeMethod(sim.airflow.stencil,'refresh',ms => pressure += ms);
  function collect(key,value) { (series[key] ??= []).push(value); }
  for (let i=0; i<warm+samples; i++) {
    pressure = flow = probe.caCells = probe.edgeMs = probe.pressureMs = probe.phaseEnd = 0;
    probe.fluxStart = probe.fluxEnd = probe.chemistryStart = 0;
    const s = backend.stats, before = { ...s };
    const t = performance.now();
    tick(sim,name,i);
    const end = performance.now();
    structures.step();
    const done = performance.now();
    if (i < warm) continue;
    const full = done-t, thermal = sim.phaseMs.thermal, wind = sim.phaseMs.airflow;
    const prep = s.preparationMs-before.preparationMs, commit = s.commitMs-before.commitMs;
    const flux = probe.fluxEnd-probe.fluxStart, edge = probe.edgeMs;
    const chemistry = probe.chemistryStart ? probe.chemistryEnd-probe.chemistryStart : 0;
    const ca = probe.caEnd-probe.particleEnd, particle = probe.particleEnd-probe.particleStart;
    const phase = probe.phaseEnd-probe.fluxEnd-edge;
    const stages = {
      thermal, fluxNet:flux-prep-commit, prep, commit, bridge:prep+commit, edge,
      phase, thermalSetup:thermal-flux-phase-edge, chemistry, ca, particle, rigid:done-end, wind,
      airflow:flow, stencilRefresh:pressure, pressure:probe.pressureMs, atmosphereAndTransport:wind-flow,
      other:end-t-thermal-wind-chemistry-ca-particle, simOnly:end-t, full,
    };
    for (const [key,value] of Object.entries(stages)) {
      collect(key+'Ms',value);
      (shares[key] ??= []).push(100*value/full);
    }
    collect('cells',sim.thermal.visitedCells);
    collect('tiles',sim.thermal.work.count);
    collect('caCells',probe.caCells);
    collect('awakeBlocks',sim.chunks.activeChunks);
    collect('copyInBytes',s.copyInBytes-before.copyInBytes);
    collect('copyOutBytes',s.copyOutBytes-before.copyOutBytes);
  }
  function summary(group) { return Object.fromEntries(Object.entries(group).map(([k,v])=>[k,stats(v)])); }
  assert.equal(backend.stats.failures,0);
  return { name,mode,trial,warm,samples,nativeCalls:backend.stats.nativeCalls, nativeAirCells:backend.stats.airCells,
    nativePacketSwaps:backend.stats.packetSwaps, sparseBypass:backend.stats.sparseBypass,tsCalls:backend.stats.tsCalls,effective:backend.effective,window:[sim.left,sim.top,sim.right,sim.bottom],
    ...summary(series), sharePercent:summary(shares), finalFieldSHA256:fieldHash(sim) };
}

const compiler = process.argv.includes('--cjs') ? 'tsc CommonJS' : 'esbuild bundle';
console.log(JSON.stringify({ compiler, node:process.version, cpu:cpus()[0].model, seed, cases,
  full:'identical preset input + SimulationEngine.step + GameStructures.step; no actors, audio or render',
  units:'ms, nearest rank; sharePercent = percentiles of paired per-tick 100 * stage / full',
  thermal:'setup + fluxNet + bridge (prep + commit) + phase (incl. sensible heat) + edge frontier writes',
  wind:'airflow (includes pressure projection and stencilRefresh) + atmosphereAndTransport',
  other:'flags, explosion dispatch, dirty advance, preset input and timers; chemistry includes combustion',
  cells:'thermal visits, tiles = 16px thermal rects; caCells = chemistry sweep; awakeBlocks = 64px residency',
}));
for (const scene of cases) {
  if (process.env.SCENE && scene.name!==process.env.SCENE) continue;
  let gold;
  const backends=modes;
  for (let trial=0; trial<scene.trials; trial++) for (let j=0; j<backends.length; j++) {
    const row=run(scene,backends[(j+trial)%backends.length],trial);
    if (!gold) gold=row.finalFieldSHA256;
    assert.equal(gold,row.finalFieldSHA256);
    console.log(JSON.stringify(row));
  }
}
