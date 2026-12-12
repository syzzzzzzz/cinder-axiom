// Fixed fixtures; all field and simulation work is included. No WebGL, GPU time or render FPS claims.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { cpus } = require('node:os');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { GameStructures } = require('../.test-build/game/GameStructures');
const { setElectromagnetism } = require('../.test-build/physics/ElectromagneticCoupling');
const { setElectrochemistry } = require('../.test-build/physics/FaradaicChemistry');
const M = require('../.test-build/core/materials');

global.__FIELD_SOLVER__ = readFileSync(
  'crates/field-solver/target/wasm32-unknown-unknown/release/field_solver.wasm').toString('base64');

function stamp(w, rows) {
  for (const [m, x0, y0, x1, y1] of rows)
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) w.set(x, y, m);
}

function seedBurden(sim) {
  const w = sim.world, em = setElectromagnetism(w, true), q = setElectrochemistry(w, true);
  em.magnetic.coilAmplitude = 2.8;
  em.magnetic.coilPeriod = 8;
  for (let k = 0; k < 8; k++) {
    const x = 22 + (k % 4) * 114, y = 20 + (k >> 2) * 120;
    stamp(w, [
      [M.STONE, x, y + 62, x + 28, y + 64],
      [M.GRAPHITE, x, y + 39, x + 1, y + 62],
      [M.GRAPHITE, x + 27, y + 39, x + 28, y + 62],
      [k & 1 ? M.BRINE : M.WATER, x + 1, y + 50, x + 27, y + 62],
      [M.AC_COIL, x + 40, y + 36, x + 64, y + 48],
      [M.AEROGEL, x + 37, y + 33, x + 67, y + 36],
      [M.METAL, x + 40, y + 24, x + 64, y + 33],
      [M.MAGNET, x + 74, y + 56, x + 78, y + 60],
    ]);
    w.set(x, y + 39, M.VOLTAGE_SRC);
    w.set(x + 27, y + 39, M.GROUND);
    em.electric.setVoltage(x, y + 39, k & 1 ? 12 : 30);
    em.magnetic.setPolarization(x + 75, y + 57, 0, 2, 2);
  }
  sim.dirty.curr.rect(0, 0, w.width - 1, w.height - 1);
  return { em, q };
}

function percentiles(samples) {
  const a = [...samples].sort((x, y) => x - y);
  const p = rate => +a[Math.ceil(rate * a.length) - 1].toFixed(4);
  return { count: a.length, p50: p(.5), p95: p(.95), p99: p(.99) };
}

const warm = 70, ticks = 180;
function run(trial) {
  const sim = new SimulationEngine(480, 270), st = new GameStructures(sim), { em, q } = seedBurden(sim);
  st.bind(true);
  const profile = process.env.PHASE14_PROFILE === '1', slices = {}, series = {};
  function measure(host, method, key) {
    const fn = host[method];
    slices[key] = 0;
    series[key] = [];
    host[method] = function(...args) {
      const now = performance.now(), result = fn.apply(this, args);
      slices[key] += performance.now() - now;
      return result;
    };
  }
  if (profile) {
    measure(em.electric, 'step', 'electric');
    measure(em.magnetic, 'step', 'magnetic');
    measure(q, 'prepare', 'faradaicSetup');
    measure(q, 'step', 'faradaic');
    measure(em.liquid, 'step', 'liquidMotion');
    measure(em, 'stepFields', 'allFields');
    measure(sim.thermal, 'step', 'thermal');
  }
  const ms = [], totals = { electricalSteps: 0, magneticSweeps: 0, chargedCells: 0, eddyDose: 0 };
  for (let i = 0; i < warm + ticks; i++) {
    if (profile) for (const k in slices) slices[k] = 0;
    const t0 = performance.now();
    sim.step();
    st.step();
    const elapsed = performance.now() - t0;
    if (i < warm) continue;
    ms.push(elapsed);
    if (profile) for (const k in slices) series[k].push(slices[k]);
    totals.electricalSteps += Number(em.electric.isPowered);
    totals.magneticSweeps += em.magnetic.sweeps;
    totals.chargedCells = Math.max(totals.chargedCells, em.electric.activePixels);
    totals.eddyDose += em.magnetic.totalHeat;
  }
  assert.equal(em.electric.backend, 'wasm');
  assert.equal(em.magnetic.backend, 'wasm');
  assert.ok(totals.electricalSteps === ticks && totals.magneticSweeps > 0 && totals.eddyDose > 0);
  return { trial, warm, ticks, cpu: cpus()[0].model, workload: 'EM_AND_ELECTROCHEMISTRY_480x270',
    node: process.version, scope: 'Node CPU full simulation and structure step, no rendering or GPU measure',
    fullMs: percentiles(ms), stageMs: Object.fromEntries(Object.entries(series).map(([k, v]) => [k, percentiles(v)])),
    ...totals, hydrogenParcels: q.hydrogenParcels, liquidQuantum: 'solver' };
}
for (let trial = 0; trial < (process.env.PHASE14_PROFILE === '1' ? 1 : 3); trial++) console.log(JSON.stringify(run(trial)));
