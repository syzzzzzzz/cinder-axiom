// Bundled separately against each source tree by benchmark-phase12a.mjs.
import { createHash } from 'node:crypto';
import { SimulationEngine } from '@sim/core/SimulationEngine';
import { W, H, WATER } from '@sim/core/materials';
import { seedCathedralShowcase } from '@sim/ui/PresetsArena';
import { tickShowcase, countActivePixels } from '@sim/ui/Presets';
import { seedSteadyStress, stepSteadyStress } from '@sim/ui/SteadyStress';

const scene = process.argv[2], sim = new SimulationEngine(W, H), w = sim.world;
const cadence = process.argv[3] === 'eco' ? 2 : 1;
if (cadence === 2) sim.setFieldCadence(cadence);
if (scene === 'replay') seedCathedralShowcase(w);
if (scene === 'steady') seedSteadyStress(w);
sim.dirty.curr.rect(0, 0, W - 1, H - 1);
const total = Math.ceil(W / 64) * Math.ceil(H / 64);
const durations = [], eligible = [], movable = [];
let seed = 0x8aca739b;
const target = scene === 'steady' ? 600 : 180;
for (let t = 0; t < target; t++) {
  const start = performance.now();
  if (scene === 'steady') stepSteadyStress(sim, t);
  if (scene === 'replay') {
    if (!(t % 20)) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      const x = 24 + seed % 76;
      w.set(x, 54, WATER);
      sim.dirty.paint(x, 54);
    }
    tickShowcase(sim, 14);
  }
  sim.step();
  const ms = performance.now() - start;
  if (t >= (scene === 'steady' ? 120 : scene === 'idle' ? 90 : 0)) {
    durations.push(ms);
    eligible.push(sim.chunks?.activeChunks ?? total);
    movable.push(countActivePixels(sim));
  }
}
function stats(values) {
  values.sort((a, b) => a - b);
  const quantile = p => values[Math.ceil(p * values.length) - 1];
  return { min: values[0], p50: quantile(.5), p95: quantile(.95), p99: quantile(.99),
    mean: values.reduce((a, b) => a + b, 0) / values.length, max: values.at(-1) };
}
const state = createHash('sha256');
for (const a of [w.mat, w.flags, w.temp, w.tempFraction, w.phaseHeat, w.burn, w.life, w.charge,
  sim.airflow.vx, sim.airflow.vy, sim.airflow.pressure, sim.atmosphere.oxygen, sim.atmosphere.fuelGas]) {
  state.update(Buffer.from(a.buffer, a.byteOffset, a.byteLength));
}
console.log(JSON.stringify({ ticks: sim.ticks, samples: durations.length, width: W, height: H, fieldCadence:cadence,
  simStepMs: stats(durations), activeChunks: stats(eligible), totalChunks: total,
  movablePixels: stats(movable), stateHash: state.digest('hex') }));
