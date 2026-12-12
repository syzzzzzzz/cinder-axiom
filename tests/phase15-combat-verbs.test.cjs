const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const root = process.env.MININOITA_TEST_BUILD || path.resolve(__dirname, '../.test-build');
const load = key => require(path.join(root, key));
const M = load('core/materials');
const { Player } = load('gameplay/Player');
const { Enemy } = load('gameplay/EnemyBody');
const { slamTargets } = load('gameplay/CombatVerbs');
const { GameStructures } = load('game/GameStructures');
const { SimulationEngine } = load('core/SimulationEngine');
const idle = { left: false, right: false, thrust: false };
function scene(floor = M.STONE) {
  const sim = new SimulationEngine(96, 72), p = new Player(), w = sim.world;
  const g = new GameStructures(sim);
  function rect(x, y, a, b, m) {
    const ids = [];
    for (let j = y; j < y + b; j++) for (let i = x; i < x + a; i++) {
      w.set(i, j, m);
      ids.push(j * w.width + i);
    }
    return ids;
  }
  rect(0, 60, 96, 1, floor);
  g.bind(true);
  p.reset(20, 48);
  return { p, sim, w, g, rect };
}

test('roll traverses a hostile contact, loses range submerged, respects a 1px wall and the 34-tick lock', () => {
  function roll(medium, wall) {
    const { p, sim, rect } = scene();
    if (medium) rect(0, 40, 90, 20, medium);
    if (wall) rect(32, 0, 1, 60, M.STONE);
    assert.ok(p.triggerDash());
    assert.equal(p.stamina, 84);
    assert.ok(!p.triggerRoll());
    const e = new Enemy('OIL_SLIME', 29, 53);
    let overlapped = false;
    for (let t = 0; t < 6; t++) {
      if (p.x < e.x + e.width && p.x + 6 > e.x) {
        overlapped = true;
        assert.equal(p.hurt(5, '油泥怪'), false);
      }
      p.step(sim, idle);
    }
    assert.ok(!p.rolling && p.hurt(5, '油泥怪'));
    const x = p.x;
    for (let t = 0; t < 27; t++) p.step(sim, idle);
    assert.ok(!p.triggerRoll());
    p.step(sim, idle);
    assert.ok(p.triggerRoll());
    if (!wall) assert.ok(overlapped);
    return x;
  }
  const dry = roll(0, false), water = roll(M.WATER, false), oil = roll(M.OIL, false);
  assert.ok(dry > 37 && dry > water && dry > oil);
  assert.ok(roll(0, true) <= 26.000001);
  console.log({ roll: { dry, water, oil } });
});

test('a full-speed dive stops at first 1px contact; one impact, no ignition, shielded targets unharmed', () => {
  const { p, sim, rect, w } = scene();
  assert.equal(p.triggerDive(sim), false);
  p.reset(20, 8);
  rect(37, 30, 1, 30, M.STONE);
  const near = new Enemy('OIL_SLIME', 28, 53), far = new Enemy('OIL_SLIME', 38, 53);
  let slams = 0;
  p.onSlam = (x, y, r) => {
    slams++;
    assert.equal(y, 59);
    assert.equal(slamTargets(sim, x, y, r, [near, far]), 1);
  };
  assert.ok(p.triggerDive(sim));
  assert.ok(!p.triggerDive(sim) && !p.triggerRoll() && !p.triggerKick(sim));
  for (let t = 0; t < 20; t++) {
    p.step(sim, idle);
    assert.ok(p.y <= 48.000001);
  }
  assert.ok(p.grounded && !p.diving && p.y === 48 && slams === 1);
  assert.ok(near.hp < 25 && near.vx > 0 && near.vy < 0);
  assert.equal(far.hp, 25);
  assert.equal(w.mat.includes(M.FIRE), false);
  assert.equal(sim.explosions.count, 0);
});

test('slam fractures real brittle floors and wood, preserving removed material as debris', () => {
  for (const floor of [M.ICE, M.CRYSTAL, M.GLASS, M.WOOD]) {
    const { p, sim, w } = scene(floor);
    p.reset(20, 22);
    assert.ok(p.triggerDive(sim));
    for (let i = 0; i < 10; i++) p.step(sim, idle);
    assert.equal(w.mat[60 * 96 + 23], M.AIR);
    assert.ok(sim.particles.count > 0);
    assert.equal(w.mat.filter(m => m === floor).length + sim.particles.count, 96);
  }
});

test('a toe sweep chooses the nearest actual enemy; full walls and cooldown reject repeat hit', () => {
  const { p, sim, rect } = scene();
  const near = new Enemy('OIL_SLIME', 29, 53), far = new Enemy('OIL_SLIME', 35, 53);
  const hits = [];
  assert.ok(p.triggerKick(sim, [far, near], (e, n, tag) => { e.hurt(n, tag); hits.push(tag); }));
  assert.deepEqual(hits, ['踢击']);
  assert.ok(near.vx > 0 && near.vy < 0 && near.hp < 25 && far.vx === 0);
  assert.ok(!p.triggerKick(sim, [near]));
  for (let t = 0; t < 18; t++) p.step(sim, idle);
  rect(27, 0, 1, 60, M.STONE);
  assert.ok(p.triggerKick(sim, [far]));
  assert.equal(far.vx, 0);
  const left = new Enemy('STONE_TURRET', 7, 48);
  p.reset(20, 48);
  p.facing = -1;
  assert.ok(p.triggerKick(sim, [left]));
  assert.ok(left.vx < 0 && -left.vx < near.vx);
});

test('kick transfers signed linear and angular impulse into loose props and existing 12B bodies', () => {
  function kick(material, extract, wall) {
    const { p, g, rect, sim } = scene();
    const ids = rect(28, 56, 6, 4, material);
    if (extract) assert.ok(g.bodies.extract(ids) > 0);
    if (wall) rect(27, 0, 1, 60, M.STONE);
    assert.ok(p.triggerKick(sim));
    const b = g.bodies.bodies[0];
    if (wall) { assert.equal(b.vx, 0); return 0; }
    assert.ok(b.vx > 0 && b.vy < 0 && Math.abs(b.omega) > 0);
    const vx = b.vx, before = b.x;
    g.step();
    assert.ok(b.x > before);
    return vx;
  }
  const ice = kick(M.ICE, false, false), iron = kick(M.IRON, false, false);
  const copper = kick(M.COPPER, false, false), magnet = kick(M.MAGNET, true, false);
  assert.ok(ice > magnet && magnet > iron && iron > copper);
  kick(M.MAGNET, true, true);
  console.log({ kick: { ice, magnet, iron, copper } });
});

test('closed oil barrel ejects actual oil parcels on impact; pool exhaustion does not erase an object', () => {
  const { p, w, sim, g, rect } = scene();
  rect(29, 47, 12, 13, M.WOOD);
  rect(31, 49, 8, 9, M.OIL);
  sim.particles.setBudget(6);
  assert.ok(p.triggerKick(sim));
  assert.equal(g.bodies.bodies[0].n, 84);
  assert.equal(sim.particles.count, 6);
  assert.equal(w.mat.filter(m => m === M.OIL).length + sim.particles.count, 72);
  const other = scene();
  other.g.bodies.setBudget(0);
  other.rect(29, 56, 6, 4, M.COPPER);
  other.p.triggerKick(other.sim);
  assert.equal(other.w.mat.filter(m => m === M.COPPER).length, 24);
});
