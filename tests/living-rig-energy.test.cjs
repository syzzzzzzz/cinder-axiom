const { test } = require('node:test');
const a = require('node:assert/strict');
const M = require('../.test-build/core/materials');
const { DETACHED } = require('../.test-build/core/Acid');
const { FOUNDATION } = require('../.test-build/core/TerrainHardness');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { Wands } = require('../.test-build/gameplay/Wands');
const { BASE_RIG } = require('../.test-build/gameplay/ModularWeapons');
const { fillCartridge } = require('../.test-build/gameplay/DungeonRigging');
const { RIG_CAPACITY, rigCharge } = require('../.test-build/gameplay/RigEnergy');

function create(parts = {}) {
  const wands = new Wands(), sim = new SimulationEngine(100, 64), w = sim.world;
  wands.startRigKit();
  wands.setRig(0, { ...BASE_RIG, ...parts });
  const slot = wands.slots[0];
  const tick = (fire = false, target) => wands.step(sim, 20.5, 24.5, 70, 24.5, fire, target);
  return { sim, w, slot, tick, wands };
}

test('rigs borrow heat and live electrical charge; dry fallback fires and walls block remote heat', () => {
  const sample = (material, wall = false) => {
    const { w, slot, tick } = create();
    slot.charge = 0;
    if (material) w.set(26, 24, material);
    if (wall) w.set(24, 24, M.STONE);
    for (let i = 0; i < 12; i++) tick();
    return slot.charge;
  };
  const dry = sample(M.AIR);
  a.ok(sample(M.FIRE) > dry * 2);
  a.ok(sample(M.SPARK) > dry * 2);
  a.equal(sample(M.FIRE, true), dry);
  const { slot, wands, tick } = create();
  slot.charge = 0;
  slot.mana = 0;
  for (let i = 0; i < 40 && !wands.casts; i++) tick(true);
  a.equal(wands.casts, 1);
  a.equal(slot.mana, 0);
});

test('surrounding water and cool steam quench an overloaded rig, without a room-wide cooling aura', () => {
  for (const [material, temp, limit] of [[M.WATER, 20, 32], [M.STEAM, 50, 18], [M.STEAM, 140, 1]]) {
    const { slot, w, tick } = create();
    slot.heat = 100;
    slot.overheated = true;
    w.set(20, 24, material);
    w.temp[24 * w.width + 20] = temp;
    tick();
    if (limit > 1) a.ok(slot.heat < 100 - limit);
    else a.ok(slot.heat >= 99);
    if (material === M.WATER) {
      tick();
      a.equal(slot.overheated, false);
    }
  }
});

test('hot shots retain a measurable damage premium after their source frame is quenched', () => {
  function damage(heat) {
    const { slot, tick } = create();
    slot.heat = heat;
    const enemy = { x:42, y:22, width:5, height:8, wet:0, damage:0, hurt(n) { this.damage += n; } };
    tick(true, enemy);
    slot.heat = 0;
    for (let i = 0; i < 8; i++) tick(false, enemy);
    return enemy.damage;
  }
  const cold = damage(0);
  a.ok(cold > 0);
  a.ok(damage(85) > cold * 1.15);
});

test('drawn oil/water/acid/iron occupy physical tank slots; released fresh water does not turn into brine', () => {
  for (const [id, mat] of [['oil', M.OIL], ['brine', M.WATER], ['acid', M.ACID], ['iron', M.IRON]]) {
    const { sim, w, slot, wands, tick } = create({ PAYLOAD:id });
    const d = {
      sim,
      run:{ state:'playing' },
      wizard:{ wands, player:{ x:17, y:18 }, resetCast() {} },
    };
    const count = () => w.mat.reduce((n, m) => n + Number(m === mat), 0);
    for (let y = 30; y < 33; y++) for (let x = 23; x < 32; x++) {
      w.set(x, y, mat);
      if (mat === M.IRON && (x !== 31 || y !== 30)) w.flags[y * w.width + x] |= DETACHED;
    }
    w.flags[30 * w.width + 30] |= FOUNDATION;
    const from = count(), picked = fillCartridge(d);
    a.ok(picked > 0 && picked <= 24);
    a.equal(count(), from - picked);
    a.equal(slot.aliquot, picked);
    a.equal(slot.aliquotMaterial, mat);
    a.equal(w.mat[30 * w.width + 30], mat);
    if (mat === M.IRON) a.equal(w.mat[30 * w.width + 31], mat);
    if (mat === M.WATER) {
      w.set(40, 24, M.STONE);
      const rest = count();
      for (let i = 0; i < 8; i++) tick(!i);
      a.equal(slot.aliquot, 0);
      a.equal(count(), rest + picked);
    }
  }
});

test('capacitor and tank metadata survive snapshot and legacy rigs migrate from actual stored charge', () => {
  const { slot, wands, sim } = create({ PAYLOAD:'brine' });
  Object.assign(slot, { charge: 51, heat: 75, aliquot: 3, aliquotMaterial: M.WATER });
  const snap = wands.exportRuntime();
  const copy = new Wands();
  copy.importRuntime(snap, [], sim);
  a.equal(rigCharge(copy.slots[0]), 51);
  a.equal(copy.slots[0].aliquotMaterial, M.WATER);
  snap.slots[0].charge = RIG_CAPACITY + 1;
  a.throws(() => copy.importRuntime(snap, [], sim), /Invalid wand runtime/);
  snap.slots[0].charge = undefined;
  snap.slots[0].mana = 14;
  copy.importRuntime(snap, [], sim);
  a.equal(rigCharge(copy.slots[0]), 14);
});
