const { test } = require('node:test');
const assert = require('node:assert/strict');
const { RoguelikeRun } = require('../.test-build/gameplay/RoguelikeRun');
const { START_KITS, startPair } = require('../.test-build/gameplay/StarterKits');
const { ARCHETYPE_RIGS } = require('../.test-build/progression/Archetypes');
const { readyRig, SLOTS } = require('../.test-build/gameplay/ModularWeapons');
const { mayAssemble, validateToolbox } = require('../.test-build/gameplay/PartsInventory');
const { Wands } = require('../.test-build/gameplay/Wands');
const { WizardLab } = require('../.test-build/gameplay/WizardLab');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const M = require('../.test-build/core/materials');

const kits = ['oil', 'storm', 'frost', 'cinder', 'lodestone', 'auger'];
const pack = rig => SLOTS.map(slot => rig[slot]).join('/');
function openRun() {
  const run = new RoguelikeRun();
  run.start('AUDIT-PLAIN', { large: true });
  return run;
}

test('Six ungated chassis: one active rig, one reserve, matching owned parts and no reselection banking', () => {
  const run = openRun(), w = new Wands();
  const rigs = new Set(Object.values(ARCHETYPE_RIGS).map(pack)), bases = new Set(), pairs = new Set();
  assert.deepEqual(Object.keys(START_KITS), kits);
  for (const id of kits) {
    assert.ok(run.chooseKit(w, id));
    const [primary, reserve] = w.slots.map(s => s.rig);
    assert.equal(w.slots.length, 2);
    assert.ok(readyRig(primary) && !rigs.has(pack(primary)));
    rigs.add(pack(primary)); bases.add(primary.CHASSIS);
    assert.deepEqual(reserve, {});
    assert.ok(validateToolbox(run.parts) && mayAssemble(run.parts, [primary, reserve], 0, primary));
    assert.deepEqual(Object.keys(run.parts.counts).sort(), [...new Set([...Object.values(primary),'empty','oil'])].sort());
    assert.deepEqual(run.parts.recovered, []);
    assert.equal(Object.values(run.anvil.bottles).reduce((a,b) => a + b), 1);
    const recipe = startPair(id);
    pairs.add(recipe.map(s => s.projectile).join('/'));
    for (const s of recipe) {
      assert.ok(run.projectiles.includes(s.projectile) && run.modifiers.includes(s.modifier));
      assert.ok(run.amplifiers.includes(s.amplifier));
    }
    const copy = new Wands();
    copy.importRuntime(w.exportRuntime());
    assert.deepEqual(copy.slots, w.slots);
  }
  assert.equal(bases.size, 6);
  assert.equal(pairs.size, 6);
  assert.ok(run.chooseKit(w, 'oil'));
  const fresh = openRun();
  fresh.chooseKit(new Wands(), 'oil');
  for (const k of ['projectiles','amplifiers','modifiers','parts']) assert.deepEqual(run[k], fresh[k]);
  const original = w.exportRuntime();
  for (const bad of ['constructor','__proto__','PRISM_ARCANIST','other']) assert.ok(!run.chooseKit(w, bad));
  run.anvil.bottles.OIL = 0;
  assert.ok(!run.chooseKit(w, 'storm'));
  assert.deepEqual(w.exportRuntime(), original);
});

test('Opening rig behavior on the same wall: ignition, electrolysis, cooling, twin lob and magnetic debris', () => {
  for (const kit of kits.slice(0, 5)) {
    const w = new Wands(), sim = new SimulationEngine(128, 48), g = sim.world;
    assert.ok(openRun().chooseKit(w, kit));
    for (let x = 43; x < 56; x++) for (let y = 1; y < 47; y++) g.set(x, y, M.STONE);
    if (kit === 'oil') for (let y = 16; y < 29; y++) g.set(42, y, M.WOOD);
    const wall = g.mat.filter(m => m === M.STONE).length;
    let burning = false, cold = false, iron = false, oil = false, brine = false;
    for (let i = 0; i < 18; i++) {
      sim.step();
      w.step(sim, 16, 22, 96, 22, i === 0);
      burning ||= g.flags.some(f => f & M.BURNING);
      cold ||= g.mat.includes(M.CRYO_GEL);
      iron ||= sim.particles.active.subarray(0, sim.particles.count).some(k => sim.particles.mat[k] === M.IRON);
      oil ||= g.mat.includes(M.OIL);
      brine ||= g.mat.includes(M.BRINE);
    }
    assert.equal(w.casts, 1);
    assert.equal(w.shots, kit === 'cinder' ? 2 : 1);
    assert.equal(g.mat.filter(m => m === M.STONE).length, wall, kit);
    if (kit === 'oil') assert.ok(burning);
    if (kit === 'storm') assert.ok(brine && w.lastField.current > 0 && w.lastField.hydrogen > 0);
    if (kit === 'frost') assert.ok(cold && w.lastPrismRays.length);
    if (kit === 'cinder') assert.ok(burning && oil);
    if (kit === 'lodestone') assert.ok(iron && w.lastField.card === 'MAGNET_PIN' && w.lastField.polarity === -1);
  }
});

test('Auger starts protected: a tap cannot excavate, a continuous 200 ms hold cuts', () => {
  let now = 0;
  const game = new WizardLab(() => now), w = game.wands, sim = new SimulationEngine(128,80);
  assert.ok(openRun().chooseKit(w, 'auger'));
  for (let x = 0; x < 128; x++) sim.world.set(x, 52, M.STONE);
  for (let x = 67; x < 75; x++) for (let y = 32; y < 52; y++) sim.world.set(x, y, M.STONE);
  game.player.reset(48, 40);
  game.aimX = 100; game.aimY = 45;
  const before = sim.world.mat.slice();
  game.casting = game.fireTap = true;
  now = 149; game.step(sim, []);
  game.casting = false; game.step(sim, []);
  game.casting = true;
  now += 199; game.step(sim, []);
  assert.equal(w.casts, 0);
  assert.deepEqual(sim.world.mat, before);
  now++; game.step(sim, []);
  assert.equal(w.casts, 1);
  assert.ok(before.some((m,i) => m === M.STONE && sim.world.mat[i] === M.AIR));
});
