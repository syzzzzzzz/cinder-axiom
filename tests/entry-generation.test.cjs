const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { macroSteps } = require('../.test-build/gameplay/MacroTower');
const { RoguelikeRun } = require('../.test-build/gameplay/RoguelikeRun');

test('staged entry preserves every rc.4 terrain lane and realizes the upgraded third camp across retries', () => {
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
  // 8d74f2b and Milestone A have identical terrain bytes. Only the 3rd pack and its E markers
  // move (different hitboxes). Pin the full upgraded roster AND the old terrain independently.
  const camp = result.value.enemies.filter(e=>e.encounter===2);
  assert.deepEqual(camp.map(e=>e.kind),['refracting_prism_wraith','resonant_tuning_warden','refracting_prism_wraith']);
  const hash = createHash('sha256').update(JSON.stringify(result.value));
  const terrain = createHash('sha256');
  for (const key of Object.keys(sim.world).sort()) {
    if (ArrayBuffer.isView(sim.world[key])) {
      terrain.update(sim.world[key]);
      hash.update(sim.world[key]);
    }
  }
  assert.equal(terrain.digest('hex'), '689a24ef5cefa8ed79be2962bc5f04da3a6c7e439b1e05dba134da2fc46151cb');
  assert.equal(hash.digest('hex'), '9c0303559b773c1b7af3ab5bd33b35e56119a7e698919b278606c5910c2ff166');
});
