const { test } = require('node:test');
const assert = require('node:assert/strict');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { WizardLab } = require('../.test-build/gameplay/WizardLab');
const { DungeonLab } = require('../.test-build/gameplay/DungeonLab');
const { generateMacroTower } = require('../.test-build/gameplay/MacroTower');
const { generateBossCathedral } = require('../.test-build/gameplay/BossCathedral');
const { ARCHETYPE_IDS, ARCHETYPE_RIGS, equipArchetype } = require('../.test-build/progression/Archetypes');
const { RELOAD_TICKS } = require('../.test-build/gameplay/PartsInventory');
const R = require('../.test-build/gameplay/DungeonRigging');

function standard() {
  const d = new DungeonLab(new SimulationEngine(), new WizardLab(), generateMacroTower, generateBossCathedral);
  d.start('AUDIT-PLAIN', { biomeId: 'CORROSIVE', large: true });
  return d;
}

test('four unlocked professions mount genuinely different hardware in the production start', () => {
  const d = standard(), w = d.wizard.wands, rows = [];
  for (const id of ARCHETYPE_IDS) {
    assert.ok(equipArchetype(d.run, w, id, 40, true));
    assert.deepEqual(w.slots[0].rig, ARCHETYPE_RIGS[id]);
    assert.deepEqual(w.slots[1].rig, {});
    assert.ok(Object.values(w.slots[0].rig).every(part => R.toolbox(d).counts[part] === 1));
    const old = w.slots[0].rig.PAYLOAD, target = old === 'oil' ? 'empty' : 'oil';
    assert.ok(R.beginReload(d, target));
    for (let i = 0; i < RELOAD_TICKS; i++) R.stepRigging(d);
    assert.equal(w.slots[0].rig.PAYLOAD, target);
    rows.push([id, ARCHETYPE_RIGS[id], target]);
  }
  assert.equal(new Set(rows.map(([,q]) => q.CHASSIS)).size, 4);
  assert.equal(new Set(rows.map(([,q]) => q.FIELD_MOD)).size, 4);
  console.log('D1_PROFESSIONS', JSON.stringify(rows));
});

test('real Depth 1 elite and vault drop a relic plus a component; pickups replace active grip', () => {
  const d = standard(), w = d.wizard.wands, p = d.wizard.player;
  const elite = d.enemies.audioTargets.find(e => e.elite);
  assert.ok(elite && elite.encounter >= 2, 'Late opening camp deliberately includes an elite');
  const start = { x: p.x, y: p.y };
  // Admission of actual generated enemy death still goes through Enemies.step and onDropGear.
  p.reset(elite.x + 18, elite.y);
  elite.hurt(10000, '环境熔岩');
  d.camera.snap(d.sim.world, p.x, p.y);
  d.enemies.step(d.sim, p, d.camera, d.run.biomeId);
  const drops = d.gear.items.filter(q => q.beacon);
  const part = drops.find(q => q.part), relic = drops.find(q => q.wand);
  assert.ok(part?.part && relic?.wand?.affix);
  for (const q of [part, relic]) {
    p.reset(q.x - 3, q.y - 6);
    assert.equal(d.gear.nearby, q);
    assert.ok(d.gear.collect());
  }
  assert.equal(w.selected, 2);
  assert.ok(w.slots[0].rig && w.slots[2].affix);
  assert.equal(R.canBuild(d), false);
  p.reset(start.x, start.y);
  assert.ok(R.canBuild(d));
  assert.ok(d.run.equip(w, 2, 'NONE', w.slots[2].projectile, 'BALANCED', R.canBuild(d)));
  assert.ok(w.installProgram(2, ['ON_HIT', 'SPARK_BOLT', 'REVERSE', 'BRINE_ORB']));
  assert.ok(w.slots[2].affix && w.slots[2].program);
  assert.ok(R.changeAtBench(d, 0, 'PAYLOAD', 'oil'));
  const previous = d.gear.items.length;
  const vault = d.tower.vault;
  assert.ok(vault);
  d.gear.treasure(vault.reward.x, vault.reward.y, vault.kind);
  const vaultDrop = d.gear.items.slice(previous);
  assert.ok(vaultDrop.some(q => q.wand?.affix) && vaultDrop.some(q => q.part));
  console.log('D1_DROPS', JSON.stringify({ elite: elite.kind, part: part.part, relic: relic.wand.affix,
    vault: vault.kind, vaultAffix: vaultDrop.find(q => q.wand).wand.affix, selected: w.selected }));
});
