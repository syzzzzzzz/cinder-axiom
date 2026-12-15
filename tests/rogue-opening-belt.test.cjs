const test = require('node:test');
const assert = require('node:assert/strict');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { Wands } = require('../.test-build/gameplay/Wands');
const { spells, wand } = require('../.test-build/gameplay/WandCatalog');
const { Player } = require('../.test-build/gameplay/Player');
const { RoguelikeRun } = require('../.test-build/gameplay/RoguelikeRun');
const { placeFirstLesson, canReselectStarter } = require('../.test-build/gameplay/DungeonLesson');
const { ARCHETYPE_IDS, createArchetypeLoadout, equipArchetype } = require('../.test-build/progression/Archetypes');
const { BELT_SIZE, equipLoot, wandLabel, wandColor } = require('../.test-build/gameplay/WandBelt');
const { BASE_RIG, readyRig, rigStats } = require('../.test-build/gameplay/ModularWeapons');
const M = require('../.test-build/core/materials');

test('all fresh dungeons start with one assembled rig, an empty frame and one class bottle', () => {
  const r = new RoguelikeRun(), w = new Wands();
  r.start('BELT', {large:true});
  for (const kit of ['oil','storm', ...ARCHETYPE_IDS, 'RANDOM']) {
    assert.ok(kit === 'oil' || kit === 'storm' ? r.chooseKit(w, kit) : equipArchetype(r, w, kit, 30, true));
    assert.equal(Object.values(r.anvil.bottles).reduce((a,b) => a + b, 0), 1);
    const primary = kit === 'oil' ? BASE_RIG : kit === 'storm'
      ? { CHASSIS: 'rail', PAYLOAD: 'brine', FIELD_MOD: 'electrode', COUPLER: 'direct' }
      : createArchetypeLoadout(kit, r.seed).rig;
    assert.deepEqual(w.slots.map(s => s.rig), [primary, {}]);
    assert.deepEqual(w.slots.map(wandLabel), [rigStats(primary).name, '空备用框架']);
    assert.equal(BELT_SIZE - w.slots.length, 2);
    assert.notEqual(wandColor(w.slots[0]), wandColor(w.slots[1]));
    assert.deepEqual(w.slots.map(s => readyRig(s.rig)), [true,false]);
    assert.equal(w.ascensions, r.ascension.owned);
    w.select(1); w.select(2); w.select(3);
    assert.equal(w.selected, 0);
    if (kit === 'oil') assert.ok(r.amplifiers.includes('OVERHEAT') && r.anvil.bottles.OIL);
    if (kit === 'storm') assert.ok(r.projectiles.includes('WATER_FLASK') && r.anvil.bottles.CRYO_GEL);
  }
});

test('found gear fills 3 then 4, survives a save, fires and only swaps the selected slot once full', () => {
  const sim = new SimulationEngine(110,90), r = new RoguelikeRun(), w = new Wands();
  r.start('BELT', {large:true}); w.startAbyssKit();
  const d = {run:r, wizard:{wands:w, player:{x:18,y:20}}, layout:{spawn:{x:18,y:20}}};
  assert.ok(canReselectStarter(d));
  const electric = wand('一', 'TRIGGER_LIGHTNING', 'SPARK_BOLT', 7, 22, 90, 33, 0, 5);
  const fireball = wand('二', 'NONE', 'FIREBALL', 7, 22, 90, 33, 0, 5);
  assert.equal(equipLoot(w, electric), 2);
  assert.equal(wandLabel(w.slots[2]), '电矢 · 命中放电');
  assert.equal(canReselectStarter(d), false);
  assert.equal(equipLoot(w, fireball), 3);
  const saved = w.exportRuntime(), fresh = new Wands();
  fresh.importRuntime(saved);
  assert.equal(fresh.selected, 3);
  assert.equal(fresh.slots[3].projectile, 'FIREBALL');
  fresh.step(sim, 36, 35, 81, 35, true);
  assert.equal(fresh.casts, 1);
  assert.ok(fresh.slots[3].mana < fireball.mana);
  const replacement = wand('三', 'NONE', 'CHAIN_LIGHTNING', 8, 20, 105, 26, 1, 3);
  fresh.select(2); assert.equal(equipLoot(fresh, replacement), 2);
  assert.deepEqual(fresh.slots.map(s => s.projectile), ['SPARK_BOLT','MINING_LASER','CHAIN_LIGHTNING','FIREBALL']);
  saved.slots.push(replacement); saved.carry.push(0);
  assert.throws(() => fresh.importRuntime(saved), /Invalid wand runtime/);
});

function practice() {
  const sim = new SimulationEngine(180,120);
  for (let x=2; x<178; x++) sim.world.set(x,70,M.STONE);
  placeFirstLesson({sim, layout:{spawn:{x:22,y:58}}, run:{floor:1},
    tower:{grammar:{},encounters:[{x:150,y:64}]}, gear:{items:[]}});
  assert.ok(sim.world.mat.includes(M.WOOD));
  assert.ok(sim.world.mat.includes(M.OIL));
  return sim;
}

test('practice cask: traversable without jumping, primary ignites it, mining cuts it without fire', () => {
  const approach = practice(), p = new Player();
  p.reset(22,58);
  for (let i=0; i<63; i++) {
    p.step(approach, {left:false,right:true,thrust:false});
    approach.step();
  }
  assert.ok(p.x > 110 && p.hp === 100);
  for (const slot of [0,1]) {
    const sim = practice(), w = new Wands();
    const wood = () => sim.world.mat.filter(m => m === M.WOOD).length;
    const before = wood();
    w.startAbyssKit(); w.select(slot);
    for (let tick=0; tick<20; tick++) {
      w.step(sim,25,63,71,67,tick === 0);
      sim.step();
    }
    const fire = sim.world.mat.includes(M.FIRE);
    if (slot === 0) assert.ok(fire && sim.world.flags.some(f => f & M.BURNING));
    else assert.ok(!fire && wood() < before);
  }
});
