const { test } = require('node:test');
const a = require('node:assert/strict');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const M = require('../.test-build/core/materials');
const { Enemies } = require('../.test-build/gameplay/Enemies');
const { Player } = require('../.test-build/gameplay/Player');
const { packDungeonGraph, unpackDungeonGraph } = require('../.test-build/game/DungeonStateGraph');
const { dungeonSaveTypes } = require('../.test-build/game/DungeonSaveTypes');

function scene() {
  const sim = new SimulationEngine(160, 112), enemies = new Enemies(), p = new Player();
  p.reset(132, 76);
  enemies.reset([{ kind: 'MIST_DAMPENER', x: 22, y: 43 }]);
  const { world: w, particles: pool } = sim;
  const tick = (n = 1) => { for (let i = 0; i < n; i++) enemies.step(sim, p); };
  const ids = m => Array.from(pool.active.slice(0, pool.count)).filter(i => pool.mat[i] === m);
  const total = m => ids(m).length + w.mat.filter(v => v === m).length;
  function checkMass(...materials) {
    const j = enemies.deaths;
    const measured = materials.reduce((sum, m) => sum + total(m) * M.density[m], 0);
    a.ok(Math.abs(j.emittedMass - measured) < 1e-6);
    a.ok(Math.abs(j.admittedMass - measured) < 1e-6);
    a.equal(j.emitted, j.admitted);
    a.ok(j.admitted <= 32);
  }
  return { sim, w, pool, enemies, p, tick, ids, total, checkMass, e: enemies.targets[0], j: enemies.deaths };
}

test('16.1 impact carries velocity until actual swept contact; no timeout fragments or wall penetration', () => {
  const { w, e, enemies, tick, j, ids, checkMass } = scene();
  for (let y = 0; y < w.height; y++) w.set(58, y, M.STONE);
  e.vx = 17; e.vy = -1;
  e.hurt(500, '动量', 'RAIL_IMPULSE');
  tick();
  a.ok(j.active[0].x > 40);
  a.equal(j.emitted, 0);
  tick();
  a.equal(j.collisions, 1);
  a.ok(j.free[0].x + 4 <= 58);
  a.ok(ids(M.ROCK).length && ids(M.FIRE).length);
  checkMass(M.ROCK, M.ASH);
  tick(12);
  a.equal(enemies.kills, 1);
  a.equal(enemies.envKills, 0);
  a.equal(j.collisions, 1);
});
test('16.1 brittle ice shards hit a second actual enemy through the production contact callback', () => {
  const { sim, pool, e, enemies, tick, ids, checkMass } = scene();
  a.ok(enemies.spawnOne(sim, 'MASON_GOLEM', 36, 39));
  const victim = enemies.targets[1], before = victim.hp;
  pool.onShardContact = (...args) => enemies.shardContact(...args);
  e.stains.brittleTicks = 30;
  e.hurt(500, '踢击'); tick();
  a.ok(ids(M.ICE).length >= 6);
  checkMass(M.ICE);
  for (let n = 0; n < 4; n++) pool.step();
  a.ok(victim.hp < before);
  a.equal(enemies.kills, 1);
});
test('16.1 acid breaks down in layers into droplets and gas, debiting only emitted matter', () => {
  const { e, tick, pool, ids, total, checkMass, j, enemies } = scene();
  e.hurt(500, '腐蚀'); e.hurt(500, '电击');
  tick();
  a.ok(total(M.ACID_GAS) > 0 && total(M.ACID) > 0);
  a.ok(j.emitted < j.admitted);
  tick(14);
  a.ok(ids(M.ACID).every(i => pool.vy[i] > 0));
  checkMass(M.ACID, M.ACID_GAS);
  a.equal(enemies.envKills, 1);
});
test('16.1 eddy discharge: five pre-carbonization ticks; ash remains hot and embers are active', () => {
  const { e, tick, pool, ids, checkMass, j } = scene();
  e.hurt(500, '环境涡流', 'FLUX_PULSE');
  tick(5);
  a.equal(j.active[0].cause, 'arc');
  a.equal(pool.count, 0);
  tick();
  a.ok(ids(M.FIRE).length > 0);
  a.ok(ids(M.ASH).every(i => pool.temp[i] > 250));
  checkMass(M.ASH);
});
test('16.1 crushing yields opposing rock velocities, a compressed silhouette and smoke', () => {
  const { e, tick, pool, ids, checkMass, j, total } = scene();
  e.hurt(500, '环境坍塌'); tick();
  a.equal(j.active[0].cause, 'crush');
  a.ok(ids(M.ROCK).some(i => pool.vx[i] > 3));
  a.ok(ids(M.ROCK).some(i => pool.vx[i] < -3));
  a.ok(total(M.SMOKE) > 0);
  checkMass(M.ROCK, M.SMOKE);
});
test('16.1 boss callback remains idempotent: 3 waves, 32 real crystals, 48 collectible coins', () => {
  const { enemies, tick, ids, checkMass, j } = scene();
  enemies.dropBossGold(65, 45); enemies.dropBossGold(65, 45);
  a.equal(enemies.coinCount, 48);
  tick(); a.equal(ids(M.CRYSTAL).length, 10);
  tick(3); a.equal(ids(M.CRYSTAL).length, 21);
  tick(5);
  a.equal(j.bossWaves, 3);
  a.equal(j.bossAge, -1);
  a.equal(ids(M.CRYSTAL).length, 32);
  checkMass(M.CRYSTAL);
});
test('16.1 blocked packets and pool starvation survive host serialization without overwriting a cell', () => {
  const { w, e, tick, pool, enemies, sim, p, j } = scene();
  for (let y = 43; y < 51; y++) for (let x = 22; x < 30; x++) w.set(x, y, M.STONE);
  e.stains.brittleTicks = 20;
  e.hurt(500, '踢击');
  tick();
  a.equal(j.emitted, 0);
  a.equal(w.mat.filter(m => m === M.STONE).length, 64);
  for (let y = 43; y < 51; y++) for (let x = 22; x < 30; x++) w.set(x, y, M.AIR);
  pool.setBudget(2); tick(4);
  a.equal(j.emitted, 2);
  a.equal(pool.count, 2);
  a.equal(j.active.length, 1);
  const bytes = packDungeonGraph(enemies, dungeonSaveTypes, { sim, w });
  const restored = unpackDungeonGraph(bytes.descriptor, bytes.data, dungeonSaveTypes, { sim, w });
  pool.setBudget(64);
  restored.step(sim, p);
  a.equal(restored.kills, 1);
  a.equal(restored.deaths.emitted, j.admitted);
  a.equal(pool.count, j.admitted);
  a.equal(restored.deaths.active.length, 0);
});
test('16.1 acid vapour actually rises under density motion as the droplet falls', () => {
  const { e, sim, tick, pool, ids, w } = scene();
  e.hurt(500, '腐蚀'); tick();
  const y = () => Math.floor(w.mat.indexOf(M.ACID_GAS) / w.width);
  const gasY = y(), drop = ids(M.ACID)[0], liquidY = pool.y[drop];
  for (let n = 0; n < 4; n++) sim.step();
  a.ok(y() >= 0 && y() < gasY);
  a.ok(pool.y[drop] > liquidY);
});
test('16.1 blocked corpses retain actor slots, reject further admission and allow one boss reserve', () => {
  const { sim, pool, enemies, tick } = scene();
  enemies.reset(Array.from({ length: 256 }, () => ({ kind: 'MIST_DAMPENER', x: 22, y: 43 })));
  pool.setBudget(0);
  for (const e of enemies.targets) { e.stains.brittleTicks = 12; e.hurt(500, '踢击'); }
  tick(2);
  a.equal(enemies.kills, 256);
  a.equal(enemies.spawnOne(sim, 'MIST_DAMPENER', 40, 40), false);
  enemies.dropBossGold(75, 50); tick();
  a.equal(enemies.deaths.active.length, 257);
  a.equal(enemies.deaths.emitted, 0);
  a.equal(pool.count, 0);
});
