const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { macroSteps } = require('../.test-build/gameplay/MacroTower');
const { RoguelikeRun } = require('../.test-build/gameplay/RoguelikeRun');
const { enemyStats } = require('../.test-build/gameplay/EnemyBody');

test('staged rc.8 entry is deterministic across route-aware retries and retains the upgraded local camps', () => {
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
  assert.equal(result.value.attempts,2);
  assert.ok(result.value.validation.valid);
  // RC8 intentionally changes generated terrain and encounters. Preserve the deterministic roster,
  // actual branch topology and new world-lane digest independently; old PHS3 snapshots are not regenerated.
  assert.ok(result.value.journey.length>2);
  assert.equal(result.value.journeyBranches.length,2);
  assert.equal(result.value.regionalJourneys.length,6);
  assert.deepEqual(result.value.coreCache,{x:664,y:505});
  assert.equal(result.value.grammar.challengeCage,true);
  assert.equal(result.value.openingDirection,-1);
  const camp = result.value.enemies.filter(e=>e.encounter===2);
  assert.deepEqual(camp.map(e=>e.kind),['refracting_prism_wraith','resonant_tuning_warden','refracting_prism_wraith']);
  // The second camp retains local species, now placed at the corresponding stage of the real route.
  const second = result.value.enemies.filter(e=>e.encounter===1);
  assert.deepEqual(second.map(e=>e.kind),['PRISM_TURRET','refracting_prism_wraith','CRYSTAL_SPIRIT']);
  assert.deepEqual(second.map(e=>[e.x+(enemyStats[e.kind][0]>>1),e.y+enemyStats[e.kind][1]]),
    [[584,368],[568,368],[552,368]]);
  assert.ok(result.value.entities.some(e=>e.kind==='K' && e.x===536 && e.y===362));
  assert.ok(second.every(a=>result.value.entities.some(e=>e.kind==='E' && e.x===a.x && e.y===a.y)));
  const hash = createHash('sha256').update(JSON.stringify(result.value));
  const terrain = createHash('sha256');
  for (const key of Object.keys(sim.world).sort()) {
    if (ArrayBuffer.isView(sim.world[key])) {
      terrain.update(sim.world[key]);
      hash.update(sim.world[key]);
    }
  }
  assert.equal(terrain.digest('hex'), '9df16f12de70d7cd79b3e9e64f76bce1fa183b71fc1057a35e9f25b8cdaeede0');
  // The material digest above is unchanged; only watch/group placements and real route metadata move.
  assert.equal(hash.digest('hex'), 'a24949d0f9048959546263db97d3f9bd327a3aa3d5c3a7b61683523ee0c9b99a');
});
