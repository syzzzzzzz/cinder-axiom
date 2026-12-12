const { test } = require('node:test');
const assert = require('node:assert/strict');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { setElectromagnetism } = require('../.test-build/physics/ElectromagneticCoupling');
const { Enemies, Enemy } = require('../.test-build/gameplay/Enemies');
const { Player } = require('../.test-build/gameplay/Player');
const { physicalCritical, spreadCritical } = require('../.test-build/gameplay/PhysicalCriticals');
const { preparePhysicalContact } = require('../.test-build/gameplay/EnemyPhysicalContact');
const { EnvironmentalSupplies } = require('../.test-build/gameplay/EnvironmentalSupplies');
const { affixDamage, affixImpact, affixMana, gearAffix } = require('../.test-build/gameplay/WandAffixes');
const { placeFirstLesson } = require('../.test-build/gameplay/DungeonLesson');
const M = require('../.test-build/core/materials');
const dry = { wet: 0, oiled: 0, tarTicks: 0, brittleTicks: 0 };

test('four physical critical predicates require both a physical condition and the correct hit', () => {
  const cases = [
    ['heat', { oiled: 42 }, '爆燃暴击'], ['arc', { wet: 42 }, '感电暴击'],
    ['impact', { brittleTicks: 30 }, '碎裂暴击'], ['flux', { magneticArmor: true }, '涡流过载'],
  ];
  for (const [hit, state, name] of cases) {
    assert.equal(physicalCritical({ ...dry, ...state }, hit), name);
    assert.equal(physicalCritical(dry, hit), undefined);
    assert.equal(physicalCritical({ ...dry, ...state }, 'other'), undefined);
  }
  assert.equal(physicalCritical({ ...dry, tarTicks: 4 }, 'heat'), '爆燃暴击');
  assert.equal(physicalCritical({ ...dry, conductive: true }, 'arc'), '感电暴击');
  assert.equal(physicalCritical({ ...dry, anchored: true }, 'flux'), '涡流过载');
});
test('status-dependent real hits and physical secondary fire, shards and AC flux', () => {
  const sim = new SimulationEngine(64, 52), s = sim.world;
  let got = [];
  function strike(lane, v, source) {
    const e = new Enemy('STONE_TURRET', 24, 24);
    e.stains[lane] = v;
    e.onCritical = k => { got.push(k); spreadCritical(sim, k, 29, 30); };
    e.hurt(10, source);
    return 48 - e.hp;
  }
  assert.ok(strike('oiled', 32, 'FIREBALL') > strike('oiled', 0, 'FIREBALL'));
  assert.ok(s.mat.includes(M.FIRE));
  assert.ok(strike('wet', 32, 'CHAIN_LIGHTNING') > strike('wet', 0, 'CHAIN_LIGHTNING'));
  assert.equal(strike('brittleTicks', 32, '踢击'), 20);
  assert.equal(strike('brittleTicks', 0, '踢击'), 10);
  assert.ok(sim.particles.count >= 3);
  assert.deepEqual(got, ['爆燃暴击', '感电暴击', '碎裂暴击']);
  function coil(period) {
    const sim = new SimulationEngine(64, 52), w = sim.world, em = setElectromagnetism(w, true);
    for (let dy = 0; dy < 7; dy++) for (let dx = 0; dx < 5; dx++)
      w.set(18 + dx, 26 + dy, M.AC_COIL);
    em.magnetic.coilPeriod = period; em.magnetic.coilAmplitude = 16;
    const e = new Enemy('STONE_TURRET', 24, 24), flesh = new Enemy('OIL_SLIME', 24, 24);
    let fluxNotices = 0;
    for (let tick = 0; tick < 16; tick++) {
      sim.step();
      // Compare periodic modulation with a fully settled DC field, not the transient at switch-on.
      if (tick < 8) continue;
      preparePhysicalContact(sim, e, tick, () => fluxNotices++);
      preparePhysicalContact(sim, flesh, tick);
    }
    return { damage: 48 - e.hp, fluxNotices, flesh: 25 - flesh.hp };
  }
  assert.deepEqual(coil(0), { damage: 0, fluxNotices: 0, flesh: 0 });
  const ac = coil(8);
  assert.ok(ac.damage > 20 && ac.fluxNotices === 1 && ac.flesh === 0, JSON.stringify(ac));
});
test('same seed: environment kill pays exactly double actual gold and one physical supply', () => {
  function attempt(environment) {
    const sim = new SimulationEngine(64, 52), p = new Player(), enemies = new Enemies();
    const loot = new EnvironmentalSupplies(), w = { mana: 21, manaMax: 90 };
    p.reset(20, 16); p.hp = 60;
    enemies.reset([{ kind: 'OIL_SLIME', x: 25, y: 19 }], 'same-supply-seed');
    enemies.onEnvironmentReward = (x, y) => loot.drop(x, y);
    enemies.targets[0].hurt(200, environment ? '火焰' : 'SPARK_BOLT');
    let received = 0;
    for (let i = 0; i < 100; i++) {
      enemies.step(sim, p);
      received += loot.step(sim, p, w);
    }
    return { gold: enemies.gold, env: enemies.envKills, received, hp: p.hp, mana: w.mana };
  }
  const direct = attempt(false), env = attempt(true);
  assert.ok(direct.gold > 0);
  assert.deepEqual(env, { gold: direct.gold * 2, env: 1, received: 1, hp: 65, mana: 39 });
  assert.deepEqual(direct, { gold: direct.gold, env: 0, received: 0, hp: 60, mana: 21 });
});
test('loot affixes cost mana, apply only on intended targets and spill physical brine', () => {
  const sim = new SimulationEngine(64, 52), target = new Enemy('STONE_TURRET', 24, 24);
  assert.equal(affixDamage('CINDER_OATH', target), 1);
  target.stains.burning = 9;
  assert.equal(affixDamage('CINDER_OATH', target), 1.45);
  assert.equal(gearAffix(1, false), undefined);
  assert.ok(gearAffix(1, true));
  assert.equal(affixMana('BRINE_SEAL'), 4);
  affixImpact(sim, 'BRINE_SEAL', undefined, 25, 25, 24, 25);
  assert.equal(sim.world.mat.includes(M.BRINE), false);
  affixImpact(sim, 'BRINE_SEAL', target, 25, 25, 24, 25);
  assert.equal(sim.world.mat.filter(v => v === M.BRINE).length, 3);
});
test('first-floor lesson uses physical liquids, movable magnet and a real wood support', () => {
  const sim = new SimulationEngine(130, 80), w = sim.world;
  for (let x = 0; x < w.width; x++) w.set(x, 47, M.STONE);
  const d = { sim, run: { floor: 1 }, tower: { grammar: {} }, layout: { spawn: { x: 10, y: 35 } },
    gear: { items: [] } };
  placeFirstLesson(d);
  assert.equal(w.mat.filter(m => m === M.MAGNET).length, 24);
  assert.equal(w.mat.filter(m => m === M.WOOD).length, 5);
  assert.equal(w.mat.filter(m => m === M.OIL).length, 16);
  assert.equal(w.mat.filter(m => m === M.BRINE).length, 18);
  assert.equal(d.gear.items[0].bottle, 'OIL');
});
test('on-kill flux uses a bounded field across a dielectric, with unarmored and far controls', () => {
  const { releaseCombatFlux } = require('../.test-build/gameplay/CombatInduction');
  const sim = new SimulationEngine(78, 62), w = sim.world;
  const trigger = new Enemy('OIL_SLIME', 22, 26);
  const nearby = new Enemy('STONE_TURRET', 32, 24), far = new Enemy('STONE_TURRET', 62, 30);
  const flesh = new Enemy('OIL_SLIME', 32, 26);
  trigger.hurt(100, 'SPARK_BOLT');
  for (let y = 13; y < 48; y++) w.set(31, y, M.GLASS);
  const before = [...w.mat];
  assert.equal(releaseCombatFlux(sim, 27, 29, [trigger, nearby, far, flesh], trigger), 1);
  assert.ok(nearby.hp < 48 && nearby.vx > 0);
  assert.equal(far.hp, 48);
  assert.equal(flesh.hp, 25);
  assert.deepEqual([...w.mat], before);
});
