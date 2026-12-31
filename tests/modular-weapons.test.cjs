const { test } = require('node:test');
const assert = require('node:assert/strict');
const M = require('../.test-build/core/materials');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { observationCode } = require('../.test-build/core/PhysicalObservations');
const { BASE_RIG, PARTS, SLOTS, readyRig, rigStats } = require('../.test-build/gameplay/ModularWeapons');
const { AlchemyAnvil } = require('../.test-build/gameplay/AlchemyAnvil');
const { WizardLab } = require('../.test-build/gameplay/WizardLab');
const { Wands } = require('../.test-build/gameplay/Wands');
const { wandHazard } = require('../.test-build/gameplay/WandSafety');

function fixture(parts = {}, face = M.STONE) {
  const sim = new SimulationEngine(128, 48), w = new Wands(), g = sim.world;
  w.startRigKit();
  assert.ok(w.setRig(0, { ...BASE_RIG, ...parts }));
  for (let y = 1; y < 48; y++) for (let x = 48; x < 58; x++) g.set(x, y, face);
  const count = id => g.mat.reduce((n, m) => n + (m === id), 0);
  const tick = (fire = false, actors = []) => {
    sim.step();
    w.step(sim, 16, 22, 96, 22, fire, actors);
  };
  return { sim, g, w, tick, count };
}

test('M1 · 1080 typed assemblies, blank frame inert and legacy reforge/infusion cannot mutate either frame', () => {
  const [chambers, payloads, mods, valves] = SLOTS.map(k => Object.keys(PARTS).filter(i => PARTS[i].slot === k));
  let n = 0;
  for (const CHASSIS of chambers) for (const PAYLOAD of payloads)
    for (const FIELD_MOD of mods) for (const COUPLER of valves) {
      const s = rigStats({ CHASSIS, PAYLOAD, FIELD_MOD, COUPLER });
      assert.ok(s.ready && s.speed > 0 && s.energy > 0 && s.energy <= 90 && s.delay > 0);
      assert.ok(Number.isFinite(s.heat + s.recoil + s.rgb));
      n++;
    }
  assert.equal(n, 1080);
  const { w, tick } = fixture();
  const a = new AlchemyAnvil(), r = { state:'rest', gold:200, floor:1 };
  a.bottles.OIL = 1;
  assert.deepEqual(w.slots.map(q => q.rig), [BASE_RIG, {}]);
  w.select(1);
  assert.equal(w.selected, 0);
  assert.equal(w.setRig(0, { CHASSIS:'oil' }), false);
  assert.equal(w.configure(0, 'NONE', 'FIREBALL'), false);
  assert.equal(w.setAmplifier(0, 'OVERHEAT'), false);
  assert.equal(a.quote(r, w, 1), null);
  assert.equal(a.commit(r, w), false);
  assert.equal(a.infuse(r, w, 'OIL'), false);
  assert.equal(a.bottles.OIL, 1);
  assert.ok(w.setRig(0, { PAYLOAD:'oil' }));
  assert.equal(readyRig(w.slots[0].rig), false);
  tick(true);
  assert.equal(w.casts, 0);
});

test('M1 · ordinary jet and close-range pulse preserve both room wall and floor under sustained fire', () => {
  for (const CHASSIS of ['jet', 'pulse']) {
    const { sim, g, w, count } = fixture({ CHASSIS });
    for (let y = 36; y < 48; y++) for (let x = 1; x < 127; x++) g.set(x, y, M.STONE);
    const before = count(M.STONE);
    for (let i = 0; i < 120; i++) {
      sim.step();
      w.step(sim, 22, 22, i < 60 ? 80 : 22, i < 60 ? 22 : 45, true);
    }
    assert.ok(w.casts >= 7);
    assert.equal(count(M.STONE), before);
  }
});

test('M1 · drill equipped on either frame requires the same continuous 200ms input; stale holds do not transfer', () => {
  for (const index of [0, 1]) {
    let time = 0;
    const game = new WizardLab(() => time), w = game.wands, sim = new SimulationEngine(128, 80);
    w.startRigKit();
    const drill = { ...BASE_RIG, CHASSIS:'drill' };
    w.setRig(index, drill);
    w.select(index);
    assert.equal(wandHazard(w.slots[index]), 'dig');
    for (let x = 0; x < 128; x++) sim.world.set(x, 52, M.STONE);
    for (let x = 67; x < 75; x++) for (let y = 32; y < 52; y++) sim.world.set(x, y, M.STONE);
    game.player.reset(48, 40);
    game.aimX = 100; game.aimY = 45;
    const before = sim.world.mat.slice();
    game.casting = game.fireTap = true;
    time = 149;
    game.step(sim, []);
    game.casting = false;
    game.step(sim, []);
    game.casting = true;
    time = 348;
    game.step(sim, []);
    w.setRig(index, drill);
    time = 380;
    game.step(sim, []);
    assert.equal(w.casts, 0);
    assert.deepEqual(sim.world.mat, before);
    game.resetCast();
    game.casting = true;
    time += 200;
    game.step(sim, []);
    assert.equal(w.casts, 1);
    assert.equal(sim.world.mat[45 * 128 + 67], M.AIR);
  }
});

test('M1 · droplets and paid aliquot follow the launch loadout; only the exposed oil face ignites', () => {
  const { tick, w, g, count } = fixture({ PAYLOAD:'oil' });
  w.slots[0].oilReserve = 5; w.slots[0].aliquot = 19;
  tick(true);
  assert.equal(count(M.OIL), 0);
  assert.equal(w.slots[0].aliquot, 0);
  assert.ok(w.setRig(0, { ...BASE_RIG, PAYLOAD:'mercury' }));
  for (let i = 0; i < 12 && !count(M.OIL); i++) tick();
  assert.equal(count(M.OIL), 2);
  assert.equal(w.slots[0].oilReserve, 22);
  assert.equal(count(M.MERCURY), 0);
  assert.ok(g.flags.some((f,i) => f & M.BURNING && g.mat[i] === M.OIL));
  const second = fixture({ PAYLOAD:'mercury' });
  for (let i = 0; i < 10; i++) second.tick(i === 0);
  assert.ok(second.count(M.MERCURY) > 0);
});

test('M1 · delayed discharge lights real electrolytic gas, direct and dry controls have no flash', () => {
  for (const [PAYLOAD, COUPLER] of [['brine','delay'], ['brine','direct'], ['empty','delay']]) {
    const { tick, g, w, count } = fixture({ PAYLOAD, COUPLER, FIELD_MOD:'electrode' });
    let gas = 0, charged = 0, flashes = 0;
    for (let i = 0; i < 25; i++) {
      tick(i === 0);
      gas = Math.max(gas, count(M.HYDROGEN));
      charged = Math.max(charged, g.flags.filter(f => f & M.ELECTRIC).length);
      g.observations.forEach((ring, k) => {
        if (ring.kinds[k] === observationCode.afterIgnition && ring.cause[k] === M.HYDROGEN) flashes++;
      });
    }
    assert.equal(gas > 0 && charged > 0 && w.lastField.current > 0, PAYLOAD === 'brine');
    assert.equal(flashes > 0, PAYLOAD === 'brine' && COUPLER === 'delay');
    assert.equal(count(M.VOLTAGE_SRC) + count(M.GROUND), 0);
  }
});

test('M1 · rail accelerates conducting packets, twin doubles the launch, pressure relief and coolant avert lock', () => {
  function sample(parts) {
    const { w, tick, count } = fixture({ PAYLOAD:'iron', FIELD_MOD:'electrode', ...parts });
    let speed = 0, steam = 0;
    for (let i = 0; i < 45; i++) {
      tick(true);
      if (!i) w.visitTrails((_x,_y,vx,vy) => { speed = Math.hypot(vx,vy); });
      steam = Math.max(steam, count(M.STEAM));
    }
    return { w, slot:w.slots[0], speed, steam };
  }
  const hot = sample({ CHASSIS:'rail' }), jet = sample({ CHASSIS:'jet' });
  assert.ok(hot.speed > jet.speed * 1.8);
  assert.ok(hot.slot.overheated);
  const vent = sample({ CHASSIS:'rail', COUPLER:'vent' });
  const cold = sample({ CHASSIS:'rail', FIELD_MOD:'coolant' });
  assert.ok(vent.steam > 0 && !vent.slot.overheated && vent.w.casts > hot.w.casts);
  assert.ok(cold.slot.heat < hot.slot.heat && cold.w.casts > hot.w.casts);
  const twin = sample({ COUPLER:'twin' });
  assert.equal(twin.w.shots, twin.w.casts * 2);
});

test('M1 · induction on iron, galvanic exchange and reversed magnetic pull use local field results', () => {
  const induction = fixture({ FIELD_MOD:'flux' }, M.IRON);
  const cell = fixture({ FIELD_MOD:'galvanic', PAYLOAD:'brine' });
  for (let i = 0; i < 12; i++) { induction.tick(!i); cell.tick(!i); }
  assert.ok(induction.w.lastField.heat > 0 && induction.w.lastField.fluxRate > 0);
  assert.ok(cell.w.lastField.current > 0 && cell.w.lastField.dissolved > 0);
  function pull(COUPLER) {
    const { tick } = fixture({ FIELD_MOD:'magnet', COUPLER });
    const t = { x:42, y:20, width:5, height:6, vx:0, vy:0, magneticArmor:true, hurt() {} };
    for (let j = 0; j < 10; j++) tick(!j, [t]);
    return t.vx;
  }
  assert.ok(pull('direct') * pull('reverse') < 0);
});

test('M1 · loaded rig, shots and pending valve restore atomically; legacy snapshots keep original grammar', () => {
  const { sim, w, tick } = fixture({ PAYLOAD:'brine', FIELD_MOD:'electrode', COUPLER:'delay' });
  tick(true);
  const restored = new Wands(), shot = w.exportRuntime();
  restored.importRuntime(shot, [], sim);
  assert.deepEqual(restored.exportRuntime(), shot);
  for (let i = 0; i < 6; i++) tick();
  const loaded = w.exportRuntime();
  assert.ok(loaded.fuses[0]?.rig);
  restored.importRuntime(loaded, [], sim);
  assert.deepEqual(restored.exportRuntime(), loaded);
  const invalid = structuredClone(loaded);
  invalid.slots[0].rig.PAYLOAD = 'drill';
  assert.throws(() => restored.importRuntime(invalid, [], sim));
  assert.deepEqual(restored.exportRuntime(), loaded);
  const legacy = new Wands();
  legacy.startAbyssKit();
  restored.importRuntime(legacy.exportRuntime());
  assert.deepEqual(restored.exportRuntime(), legacy.exportRuntime());
});
