const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../.test-build/core/DepthGradient');
const game = require('../.test-build/gameplay/BiomeClimate');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { METAL } = require('../.test-build/core/materials');

const baseline = {
  MINES: [0, 0], FLOODED: [-4, -0.02], CORROSIVE: [8, -0.08],
  FOUNDRY: [42, -0.04], FROZEN_VAULT: [-58, 0], CRYSTAL_HALL: [-6, 0],
};

test('all six climate profiles preserve the original row coefficients, caps and precision', () => {
  for (const [id, [temperatureC, oxygen]] of Object.entries(baseline)) {
    for (const depth of [NaN, 1, 3.5, 9, 1500]) {
      const d = Number.isFinite(depth) ? depth - 1 : 0;
      const g = new core.DepthGradient(depth, { temperatureC, oxygen }, 960);
      for (const y of [0, 48, 49, 479, 480, 911, 912, 959]) {
        const n = Math.max(0, Math.min(1, (y - 48) / 864));
        const ambientTempC = 18 + d * 28 + n * 32 + temperatureC;
        const ambientOxygen = Math.max(0.28, Math.min(1, 1 - d * 0.08 - n * 0.12 + oxygen));
        const ambientPressureAtm = Math.min(3, 1 + d * 0.22 + n * 0.28);
        assert.deepEqual(game.sampleDepthField(depth, y, id), { ambientTempC, ambientOxygen, ambientPressureAtm });
        assert.equal(g.temperature[y], Math.fround(Math.min(32000, ambientTempC)));
        assert.equal(g.oxygen[y], Math.fround(ambientOxygen));
        assert.equal(g.pressure[y], Math.fround(ambientPressureAtm));
        assert.equal(g.boilingRise[y], Math.fround(6 * (ambientPressureAtm - 1)));
      }
    }
  }
});

test('numeric injection and dungeon adapter replay the same heat pulse and oxygen evolution', () => {
  const a = new SimulationEngine(64, 96);
  const b = new SimulationEngine(64, 96);
  core.configureDepthGradient(a, 3, { temperatureC: 8, oxygen: -0.08 });
  game.configureDepthGradient(b, 3, 'CORROSIVE');
  for (const sim of [a, b]) {
    sim.world.set(32, 71, METAL);
    sim.thermal.depositEnergy(32, 71, 500);
    sim.atmosphere.seedChamber(12, 16, 20, 16, 0.3);
    for (let i = 0; i < 120; i++) sim.step();
  }
  assert.deepEqual(a.world.temp, b.world.temp);
  assert.deepEqual(a.world.tempFraction, b.world.tempFraction);
  assert.deepEqual(a.atmosphere.oxygen, b.atmosphere.oxygen);
  assert.equal(a.chunks.activeChunks, b.chunks.activeChunks);
});
