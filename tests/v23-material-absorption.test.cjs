// Exercise the production optical readback sink, not a duplicate temperature model.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const M = require('../.test-build/core/materials');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { createOpticalSink } = require('../.test-build/render/OpticalDose');

test('registered absorption is bounded and compiles to a typed lane independent of wall occlusion', () => {
  for (const p of M.properties) {
    assert.ok(Number.isFinite(p.lightAbsorption) && p.lightAbsorption >= 0 && p.lightAbsorption <= 1, p.symbol);
    assert.equal(M.lightAbsorption[p.id], Math.fround(p.lightAbsorption));
  }
  assert.equal(M.meta(M.STONE) >>> 24, M.meta(M.METAL) >>> 24);
  assert.ok(M.lightAbsorption[M.STONE] > M.lightAbsorption[M.METAL]);
});

test('same incident optical dose deposits material-weighted heat; empty cells receive none', () => {
  const sim = new SimulationEngine();
  const sink = createOpticalSink(sim, 0, 0, 0);
  for (const m of [M.AIR, M.METAL, M.STONE, M.ICE]) {
    sim.world.set(24, 24, m);
    const i = sim.world.width * 24 + 24;
    const temperature = () => sim.world.temp[i] + sim.world.tempFraction[i];
    const before = temperature(), deposited = sink.deposit(24, 24, 12);
    assert.ok(Math.abs(deposited - 12 * M.lightAbsorption[m]) < 1e-5, M.properties[m].symbol);
    assert.ok(Math.abs(temperature() - before - deposited / M.heatCapacity[m]) < 1e-4);
  }
});
