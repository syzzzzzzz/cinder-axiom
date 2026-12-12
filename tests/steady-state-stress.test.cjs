const test = require('node:test');
const assert = require('node:assert/strict');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { countActivePixels } = require('../.test-build/ui/Presets');
const { seedSteadyStress, stepSteadyStress } = require('../.test-build/ui/SteadyStress');
const { AIR, WATER, OIL, SAND, FIRE, LAVA } = require('../.test-build/core/materials');

test('metered feed independently supplies five phases and the drain removes actual material', () => {
  const sim = new SimulationEngine();
  seedSteadyStress(sim.world);
  const { world: w } = sim, seen = new Set();
  for (let t = 0; t < 75; t++) {
    for (let x = 2; x < w.width - 2; x++) w.set(x, 12, AIR);
    w.set(25, w.height - 12, OIL);
    stepSteadyStress(sim, t);
    assert.equal(w.mat[(w.height - 12) * w.width + 25], AIR);
    for (let x = 2; x < w.width - 2; x++) seen.add(w.mat[12 * w.width + x]);
  }
  for (const m of [WATER, OIL, SAND, FIRE, LAVA]) assert.ok(seen.has(m));
});

test('three independent 600-tick furnace runs sustain 20k–45k genuinely active mobile pixels', (t) => {
  for (let trial = 1; trial <= 3; trial++) {
    const sim = new SimulationEngine();
    seedSteadyStress(sim.world);
    sim.dirty.curr.rect(0, 0, sim.world.width - 1, sim.world.height - 1);
    const series = [];
    let blasts = 0;
    for (let frame = 1; frame <= 600; frame++) {
      stepSteadyStress(sim, sim.ticks);
      if (sim.ticks > 0 && sim.ticks % 93 === 0 && sim.explosions.count > 0) blasts++;
      sim.step();
      if (frame >= 120) series.push(countActivePixels(sim));
    }
    assert.equal(blasts, 6);
    assert.equal(series.length, 481);
    series.sort((a, b) => a - b);
    const min = series[0], max = series.at(-1), median = series[240];
    const mean = series.reduce((sum, v) => sum + v, 0) / series.length;
    t.diagnostic(JSON.stringify({ trial, min, median, mean, max }));
    assert.ok(min >= 20_000 && max <= 45_000, JSON.stringify({ trial, min, max }));
    assert.ok(min <= median && median <= max && min <= mean && mean <= max);
  }
});
