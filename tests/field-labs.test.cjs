const { test } = require('node:test');
const assert = require('node:assert/strict');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { THERMAL_LAB, AIRFLOW_LAB, fillFlowTracers } = require('../.test-build/core/FieldLabs');
const M = require('../.test-build/core/materials');

test('sandbox thermal rig has an intact ten-pixel wall and three independently observed samples', () => {
  const sim = new SimulationEngine();
  sim.lab(THERMAL_LAB);
  const w = sim.world;
  const at = (x, y) => w.mat[y * w.width + x];
  for (let y = 34; y < 234; y++) {
    for (let x = 230; x < 240; x++) assert.equal(at(x, y), M.METAL);
  }
  assert.equal(at(239, 82), M.METAL);
  assert.equal(at(240, 82), M.ICE);
  assert.equal(at(240, 152), M.WATER);
  assert.equal(at(240, 222), M.GUNPOWDER);
  let melted = false, exploded = false, boiled = false;
  for (let n = 0; n < 500 && !(melted && exploded && boiled); n++) {
    sim.step();
    if (sim.materialAudio.iceMelt) {
      for (let y = 39; y < 86 && !melted; y++) {
        for (let x = 240; x < 264; x++) if (at(x, y) === M.WATER) melted = true;
      }
    }
    if (sim.frameEvents.explosionCount) exploded = true;
    if (sim.frameEvents.vaporizeCount) {
      for (let y = 109; y < 156 && !boiled; y++) {
        for (let x = 240; x < 379; x++) if (at(x, y) === M.STEAM) boiled = true;
      }
    }
  }
  assert.deepEqual({ melted, boiled, exploded }, { melted: true, boiled: true, exploded: true });
});

test('sandbox wind rig: compare tagged smoke to the identical unpulsed scene', () => {
  function replay(pulse) {
    const sim = new SimulationEngine();
    sim.lab(AIRFLOW_LAB);
    const w = sim.world;
    fillFlowTracers(w);
    // An unused charge timestamp tags the original smoke only, not later blast or fire products.
    for (let i = 0; i < w.size; i++) if (w.mat[i] === M.SMOKE) w.charge[i] = 609;
    if (pulse) sim.explodeFromSpell(99, 143, 10, 2);
    for (let i = 0; i < 20; i++) sim.step();
    let count = 0, sum = 0;
    for (let i = 0; i < w.size; i++) {
      if (w.mat[i] !== M.SMOKE || w.charge[i] !== 609) continue;
      count++;
      sum += i % w.width;
    }
    assert.ok(count > 120);
    return sum / count;
  }
  assert.ok(replay(true) > replay(false) + 5, 'the real pressure pulse pushes the tagged tracer downstream');
});
