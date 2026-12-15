const { test } = require('node:test');
const assert = require('node:assert/strict');
const M = require('../.test-build/core/materials');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { DungeonLab } = require('../.test-build/gameplay/DungeonLab');
const { WizardLab } = require('../.test-build/gameplay/WizardLab');
const { generateMacroTower } = require('../.test-build/gameplay/MacroTower');
const { generateBossCathedral } = require('../.test-build/gameplay/BossCathedral');
const { canBuild } = require('../.test-build/gameplay/DungeonRigging');
const { routeWand, originalPlan, borrowOriginal } = require('../.test-build/gameplay/WandRoute');
const { Wands } = require('../.test-build/gameplay/Wands');
const { previewProgram } = require('../.test-build/gameplay/WandProgram');
const { affixMana } = require('../.test-build/gameplay/WandAffixes');
const { spells } = require('../.test-build/gameplay/WandCatalog');

test('production workshop landings stock real programs, cathedral offers the capstone before its boss', () => {
  // Exercise the real factories with assisted floor selection; browser verification covers normal transitions.
  const d = new DungeonLab(new SimulationEngine(), new WizardLab(), generateMacroTower, generateBossCathedral);
  const { wands: w, player: p } = d.wizard;
  const pose = q => p.reset(q.x - 3, q.y - 6);
  for (const depth of [2, 3, 4]) {
    if (depth === 4) assert.ok(d.jumpToBoss());
    else d.jump(depth);
    const frames = w.slots.slice(0, 2);
    const candidates = d.gear.items.filter(q => q.wand && originalPlan(q.wand));
    assert.equal(candidates.length, 1);
    const q = candidates[0], plan = originalPlan(q.wand);
    assert.equal(q.wand.affix, [,, 'OIL_SIGIL', 'FLUX_WAKE', 'CINDER_OATH'][depth]);
    assert.deepEqual(q.wand.program, plan.program);
    assert.equal(q.price, 0);
    assert.ok(q.beacon);
    if (depth === 4) {
      assert.ok(d.boss && !d.boss.dead);
      const supply = d.tower.cathedral.station;
      assert.equal(q.x, supply.x + 17);
      pose(supply);
      assert.equal(d.gear.nearby.spell, 'CRYO_JET');
      assert.ok(d.enter());
      assert.ok(d.run.projectiles.includes('CRYO_JET'));
    }
    for (let i = 0; i < 15; i++) d.gear.step();
    pose(q);
    assert.equal(canBuild(d), depth < 4);
    assert.equal(d.gear.nearby, q);
    w.select(0);
    const belt = w.slots.slice();
    assert.ok(d.enter());
    assert.equal(w.slots[w.selected], q.wand);
    assert.deepEqual(w.slots.slice(0, 2), frames);
    assert.equal(w.slots.length, Math.min(4, depth + 1));
    if (depth === 3) {
      const [oil, flux] = w.slots.slice(2);
      assert.ok(!borrowOriginal(d, flux, frames[0]));
      assert.ok(!borrowOriginal(d, routeWand(3), oil), 'A missing donor cannot loan its recipe');
      assert.ok(borrowOriginal(d, flux, oil));
      assert.deepEqual(oil.program, flux.program);
      assert.equal(oil.affix, 'OIL_SIGIL');
      assert.equal(flux.affix, 'FLUX_WAKE');
      assert.ok(borrowOriginal(d, oil, oil), 'Restore the original after trying a different build');
      assert.deepEqual(oil.program, routeWand(2).program);
    }
    if (depth === 4) {
      assert.ok(!borrowOriginal(d, q.wand, w.slots[3]), 'A live cathedral is not a workshop');
      assert.ok(d.gear.items.some(drop => drop.wand === belt[2]));
      assert.equal(w.slots[3], belt[3]);
      assert.equal(d.gear.nearby, undefined, 'Do not re-grab the discarded wand on the same spot');
      assert.equal(d.boss.dead, false);
    }
    console.log('ROUTE_LOOT', depth, q.x, q.y, q.wand.name, q.wand.affix, q.wand.program.join('/'));
  }
  for (const n of [1, 5, 6, 8]) assert.equal(routeWand(n), undefined);
});

function fire(depth, burning = 0, fatal = false, restore = false) {
  const s = new SimulationEngine(144, 72), events = [], hits = [];
  const target = {
    x: 46, y: 26, width: 9, height: 24, wet: 0, dead: false, stains: { burning, oiled: 0 },
    hurt(n, why) { hits.push([n, why]); this.dead = fatal; },
  };
  const armored = { ...target, x: 50, width: 2, y: 31, height: 2, magneticArmor: true, vx: 0, vy: 0,
    hurt(n, why) { hits.push([n, why]); } };
  const group = [target, armored];
  let w = new Wands();
  w.startRigKit();
  const slot = routeWand(depth);
  w.swapLoot(2, slot);
  const cost = previewProgram(slot.program).cost + affixMana(slot.affix);
  assert.equal(w.manaCost(), cost);
  w.step(s, 13, 32, 121, 32, true, group);
  assert.equal(slot.mana, slot.manaMax - cost);
  w.select(0);
  if (restore) {
    const saved = JSON.parse(JSON.stringify(w.exportRuntime(group)));
    assert.equal(saved.programs.flights[0].affix, slot.affix);
    w = new Wands();
    w.importRuntime(saved, group, s);
    const broken = structuredClone(saved);
    broken.programs.flights[0].affix = '__proto__';
    assert.throws(() => w.importRuntime(broken, group, s), /program flight/);
  }
  w.programs.onAction = (_, result) => events.push(result);
  for (let i = 0; i < 24; i++) w.step(s, 13, 32, 121, 32, false, group);
  assert.equal(w.programs.pending, 0);
  return { events, hits, s, armored };
}

test('Oilbrand’s oil affix survives switching frames and cold flight restore; all three embers land', () => {
  const direct = fire(2), restored = fire(2, 0, false, true);
  assert.deepEqual(restored.s.world.mat, direct.s.world.mat);
  assert.deepEqual(restored.events, direct.events);
  assert.equal(restored.hits.length, 1);
  assert.equal(restored.s.world.mat.filter(m => m === M.OIL).length, 3);
  assert.equal(restored.events.length, 3);
  assert.ok(restored.events.every(a => a.card === 'EMBER_SEED' && a.placed > 0));
  assert.ok(restored.s.world.mat.filter(m => m === M.FIRE).length > 9);
});

test('Flux Wake sends current, then induction; only a lethal hit releases a second pulse', () => {
  const a = fire(3), b = fire(3, 0, true);
  assert.ok(a.events[0].placed > 0 && a.events[1].current > 0 && Math.abs(a.events[2].fluxRate) > 0);
  assert.equal(a.armored.vy, 0);
  assert.ok(b.armored.vy < 0);
  assert.ok(b.hits.length > a.hits.length);
});

test('Cinder Heart couples ignition and flux, the extra damage needs a burning target', () => {
  const normal = fire(4), hot = fire(4, 1);
  assert.ok(normal.events[0].placed > 0 && Math.abs(normal.events[3].fluxRate) > 0);
  assert.equal(normal.hits[0][0], spells.FIREBALL[1] * .64);
  assert.equal(hot.hits[0][0], normal.hits[0][0] * 1.45);
});

test('Faraday solder accepts all sixteen impact phases, with no hit before carrier arrival', () => {
  const { PhysicalBoss } = require('../.test-build/gameplay/PhysicalBoss');
  const { generatePhysicalBossHall } = require('../.test-build/gameplay/PhysicalBossHall');
  const { castFieldSpell } = require('../.test-build/gameplay/WandFieldSpells');
  const sim = new SimulationEngine(), w = new Wands();
  generatePhysicalBossHall(sim, 'AUDIT-PLAIN', 3);
  const boss = new PhysicalBoss(sim, true), [first, next] = boss.anchors;
  w.startRigKit();
  w.swapLoot(2, routeWand(3));
  const hits = [];
  w.programs.onAction = ({ tick }, r) => hits.push([tick, r.card, r.y, r.heat]);
  const step = fire => w.step(sim, first.x, first.y - 34, first.x, first.y + 11, fire, boss.targets);
  for (let i = 0; i < 7; i++) step(i === 0);
  assert.equal(first.induction, 0);
  assert.equal(hits.length, 0);
  step(false);
  const dose = first.induction;
  assert.ok(dose > 0);
  assert.deepEqual(hits.at(-1), [8, 'FLUX_PULSE', first.y + 1, dose]);
  for (let i = 0; i < 10; i++) step(false);
  assert.equal(first.induction, dose);
  assert.equal(boss.shellHp, 3, 'An induction pulse is not an automatic boss unlock');

  const samples = [];
  for (let dy = -2; dy <= 1; dy++) for (let dx = -2; dx <= 1; dx++) {
    const before = next.induction;
    castFieldSpell(sim, 'FLUX_PULSE', next.x + dx, next.y + dy, 0, 1, boss.targets);
    samples.push(next.induction - before);
  }
  console.log('FARADAY_PHASES', first.y + 1, dose, samples.join('/'));
  assert.ok(samples.every(q => q > 0));

  // Two narrow conductors separated by insulation do not form a closed solver cell.
  const small = new SimulationEngine(96, 72);
  for (let y = 35; y < 39; y++) for (let x = 40; x < 47; x++)
    small.world.set(x, y, x === 43 ? M.GLASS : M.SOLDER);
  assert.equal(castFieldSpell(small, 'FLUX_PULSE', 43, 33, 0, 1).heat, 0);

  // A shifted patch must not become extra reach. Observe actual thermal writes at the outer edge.
  for (let y = 14; y < 55; y++) for (let x = 24; x < 65; x++) small.world.set(x, y, M.SOLDER);
  const deposit = small.thermal.depositEnergy.bind(small.thermal);
  small.thermal.depositEnergy = (x, y, q) => {
    assert.ok(x >= 27 && x < 59 && y >= 17 && y < 49);
    return deposit(x, y, q);
  };
  const far = { x: 28, y: 32, width: 2, height: 2, magneticArmor: true, hurt() { assert.fail('extra reach'); } };
  assert.ok(castFieldSpell(small, 'FLUX_PULSE', 43, 33, 0, 1, [far]).heat > 0);
});
