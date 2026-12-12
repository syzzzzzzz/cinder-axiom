const { test } = require('node:test');
const assert = require('node:assert/strict');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const M = require('../.test-build/core/materials');
const presets = require('../.test-build/ui/PresetsFields');

function fixture(seed) {
  const sim = new SimulationEngine();
  sim.clear();
  seed(sim.world);
  sim.dirty.curr.rect(0, 0, 479, 269);
  return sim;
}

test('6D sealed furnace melts ice, boils water, condenses steam then auto-ignites its isolated powder', () => {
  const sim = fixture(presets.seedThermalShowcase);
  const times = {};
  const w = sim.world;
  for (let t = 1; t <= 410; t++) {
    sim.step();
    if (sim.materialAudio.iceMelt) times.melt ??= t;
    if (sim.frameEvents.vaporizeCount) times.boil ??= t;
    if (sim.frameEvents.condenseCount) times.condense ??= t;
    if (sim.frameEvents.explosionCount) {
      times.blast = t;
      break;
    }
    assert.equal(w.mat[220 * w.width + 283], M.METAL, 'seal remains intact before ignition');
  }
  assert.ok(
    times.melt < times.boil && times.boil < times.condense && times.condense < times.blast,
    JSON.stringify(times),
  );
});

test('6D wind tunnel: three powder stations explode; only their pressure-driven flame lights the oil', () => {
  function run(transmitPressure) {
    const sim = fixture(presets.seedWindShowcase);
    const stations = new Set();
    sim.explosions.onImpact = (kind, x) => {
      if (kind === 'blast') stations.add(x < 111 ? 1 : x < 206 ? 2 : 3);
    };
    // Control keeps explosions, sparks, fire emissions and material reactions intact.
    if (!transmitPressure) sim.explosions.airflow = undefined;
    const w = sim.world;
    let oil = false;
    for (let t = 1; t <= 240; t++) {
      presets.stepFieldShowcase(sim, 13, t);
      sim.step();
      for (let y = 135; !oil && y < 175; y++)
        for (let x = 305; x < 354; x++) {
          const i = y * w.width + x;
          if (w.mat[i] === M.OIL && w.flags[i] & M.BURNING) oil = true;
        }
    }
    assert.equal(stations.size, 3);
    return oil;
  }
  assert.equal(run(true), true);
  assert.equal(run(false), false);
});
