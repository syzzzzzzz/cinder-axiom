const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { macroSteps } = require('../.test-build/gameplay/MacroTower');
const { RoguelikeRun } = require('../.test-build/gameplay/RoguelikeRun');

test('staged entry preserves the validated rc.4 layout and every typed world lane across retries', () => {
  const sim = new SimulationEngine(), run = new RoguelikeRun();
  run.start('fixed-seed-1', { large: true });
  const steps = macroSteps(sim, run.seed, 1, run.biomeId);
  const stages = new Set();
  let result;
  while (!(result = steps.next()).done) {
    assert.equal(sim.ticks, 0);
    stages.add(result.value);
  }
  assert.ok(stages.has('route') && stages.has('validation') && stages.has('vault'));
  assert.equal(result.value.attempts, 2);
  assert.ok(result.value.validation.valid);
  const hash = createHash('sha256').update(JSON.stringify(result.value));
  for (const key of Object.keys(sim.world).sort()) {
    if (ArrayBuffer.isView(sim.world[key])) hash.update(sim.world[key]);
  }
  assert.equal(hash.digest('hex'), 'cb00e1d8c9fa3ed8640dc8252f33c405c77058d2184c46754de5fdb54c837947');
});
