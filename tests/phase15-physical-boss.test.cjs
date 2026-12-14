const assert = require('node:assert/strict');
const { test } = require('node:test');
const path = require('node:path');
const root = process.env.MININOITA_TEST_BUILD || path.resolve(__dirname, '../.test-build');
const load = key => require(path.join(root, key));
const M = load('core/materials');
const { GameStructures } = load('game/GameStructures');
const { SimulationEngine } = load('core/SimulationEngine');
const { generatePhysicalBossHall, nodeFixture, poolFixture } = load('gameplay/PhysicalBossHall');
const { PhysicalBossNode } = load('gameplay/PhysicalBossNode');
const { PhysicalBossStorm } = load('gameplay/PhysicalBossStorm');
const { PhysicalBoss } = load('gameplay/PhysicalBoss');
const { Enemy } = load('gameplay/EnemyBody');
const { preparePhysicalContact } = load('gameplay/EnemyPhysicalContact');
const { drawEliteTraits, traits } = load('gameplay/EliteTraits');

const p = { x: 514, y: 710, width: 8, height: 12, hp: 100, hurt(n) { this.hp -= n; } };
function strike(s, x, material, speed) {
  const cells = [];
  for (let y = 701; y < 706; y++) for (let a = x - 3; a < x + 3; a++) {
    s.world.set(a, y, material);
    cells.push(y * s.world.width + a);
  }
  assert.ok(s.explosions.rigid.extract(cells, 0, speed, 0) > 0);
}
function clone(boss) {
  const save = JSON.parse(JSON.stringify(boss.save()));
  const copy = new PhysicalBoss(boss.sim);
  copy.restore(save);
  assert.deepEqual(copy.save(), save);
  assert.throws(() => copy.restore({ ...save, state: { ...save.state, hp: 0 } }), RangeError);
  assert.deepEqual(copy.save(), save);
  return copy;
}
test('Faraday: simultaneous real induction, Joule and conducting impact; no DPS until actual shard return', () => {
  const s = new SimulationEngine(48, 48);
  const layout = generatePhysicalBossHall(s, 'coil', 8);
  const w = s.world, structures = new GameStructures(s);
  structures.bind(true);
  assert.equal(layout.cathedral.anchors.length, 3);
  s.setActiveWindow(500, 560, 1080, 820);
  let boss = new PhysicalBoss(s);
  const [a, b, c] = boss.anchors;
  assert.equal(boss.supply(p), false);
  assert.ok(boss.supply({ ...p, x: a.x, y: a.y - 15 }));
  assert.equal(w.mat[a.y * w.width + a.x], M.AC_COIL);
  w.set(b.x - 12, b.y, M.VOLTAGE_SRC, true);
  strike(s, c.x, M.IRON, 4);
  boss.step(p);
  assert.equal(c.release, '撞击');
  const step = () => {
    s.step();
    structures.step();
    boss.core.hurt(1e9, 'FIREBALL');
    boss.blast(800, 620, 120, 1e9);
    boss.step(p);
    boss.step(p);
    assert.equal(boss.hp, boss.maxHp);
  };
  for (let i = 1; i <= 300 && boss.phase === 1; i++) {
    step();
    if (i === 80) boss = clone(boss);
  }
  assert.equal(boss.phase, 2);
  assert.deepEqual(boss.anchors.map(n => n.release), ['涡流', '焦耳', '撞击']);
  assert.ok(boss.anchors[0].molten && boss.anchors[1].molten);
  assert.ok(boss.anchors[2].peakMomentum >= 480);
  const openTick = s.ticks;
  let high = 0, low = 0;
  for (let i = 0; i < 110; i++) {
    step();
    high = Math.max(high, boss.storm.bz);
    low = Math.min(low, boss.storm.bz);
  }
  assert.equal(boss.phase, 2, 'no automatic transition from the storm');
  assert.ok(high > 1 && low < -1 && boss.storm.bubbles > 0);
  boss = clone(boss);
  assert.ok(boss.supply({ ...p, x: 796, y: 665 }));
  for (let i = 0; i < 110 && boss.phase === 2; i++) step();
  assert.equal(boss.phase, 3);
  assert.equal(boss.storm.recovered, '磁反制');
  assert.ok(boss.stunTicks > 0);
  let deaths = 0;
  boss.onDefeated = () => deaths++;
  boss.core.hurt(999, 'SPARK_BOLT');
  boss.blast(800, 620, 120, 999);
  assert.ok(boss.dead);
  assert.equal(deaths, 1);
  console.log(JSON.stringify({ openTick, high, low, endTick: s.ticks, ...boss.snapshot() }));
});

test('low momentum, insulated and receding bodies cannot release a regulator, direct hits never count', () => {
  const s = new SimulationEngine(1056, 840), structures = new GameStructures(s);
  structures.bind(true);
  const boss = new PhysicalBoss(s);
  for (const a of boss.anchors) nodeFixture(s, a.x);
  strike(s, 644, M.IRON, .1);
  strike(s, 800, M.OBSIDIAN, 12);
  strike(s, 956, M.COPPER, -12);
  for (let i = 0; i < 151; i++) {
    s.ticks++;
    boss.core.hurt(1e12, '环境断链');
    boss.blast(800, 620, 500, 1e12);
    boss.step({ ...p, x: 750, y: 620 });
    if (i === 107) assert.equal(boss.telegraphTicks, 42);
  }
  assert.equal(boss.events.volleys, 1);
  assert.equal(boss.shellHp, 3);
  assert.equal(boss.hp, boss.maxHp);
});

test('storm: severed electrolyte produces no credit; actual burning cathode gas opens the other counter', () => {
  const s = new SimulationEngine(904, 840), w = s.world;
  poolFixture(s);
  const storm = new PhysicalBossStorm();
  storm.activate(s);
  w.set(810, 807, M.GLASS, true);
  for (let i = 0; i < 36; i++) storm.step(s, p, ++s.ticks);
  assert.equal(storm.bubbles, 0);
  w.set(810, 807, M.GROUND, true);
  for (let i = 0; i < 36; i++) storm.step(s, p, ++s.ticks);
  const gas = w.mat.indexOf(M.HYDROGEN);
  assert.ok(storm.bubbles > 0 && gas !== -1);
  assert.equal(storm.recovered, '');
  s.chemistry.ignite(gas);
  storm.step(s, p, ++s.ticks);
  assert.equal(storm.recovered, '气泡冲击');
});

test('elite glyphs advertise armor, fire, conduction and mercury; actual state counters change outcomes', () => {
  const s = new SimulationEngine(128, 64);
  const mobs = traits.map((_, i) => new Enemy('OIL_SLIME', 16 + i * 25, 20, true, 4));
  const labels = [];
  const ctx = {};
  const { attachLettering } = require('../.test-build/ui/WorldLettering');
  attachLettering(ctx, (text, x, y, kind) => {
    assert.equal(kind, 'trait');
    assert.ok(Number.isFinite(x) && Number.isFinite(y));
    labels.push(text);
  });
  drawEliteTraits(ctx, mobs);
  for (const t of traits) assert.ok(labels.some(text => text.includes(t)));
  const damage = (e, kind) => {
    const before = e.hp;
    e.hurt(3, 'spell', kind);
    return before - e.hp;
  };
  const [armor, fire, conductor, core] = mobs;
  assert.ok(damage(armor, 'SPARK_BOLT') < 2);
  assert.ok(damage(armor, 'FLUX_PULSE') > 6);
  for (const e of mobs) preparePhysicalContact(s, e, 1);
  assert.ok(s.world.mat.includes(M.FIRE));
  assert.ok(s.world.mat.includes(M.MERCURY) && core.mercuryStock === 11);
  const dry = damage(fire, 'SPARK_BOLT');
  fire.stains.wet = 25;
  assert.ok(damage(fire, 'SPARK_BOLT') > dry);
  const base = damage(conductor, 'CHAIN_LIGHTNING');
  conductor.stains.wet = 22;
  assert.ok(damage(conductor, 'CHAIN_LIGHTNING') > base * 2);
  core.stains.brittleTicks = 20;
  assert.ok(damage(core, 'RAIL_IMPULSE') > 6);
});
