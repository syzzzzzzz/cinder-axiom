const test = require('node:test');
const assert = require('node:assert/strict');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { AIR, ICE } = require('../.test-build/core/materials');
const { WandGlowPool } = require('../.test-build/gameplay/WandGlowPool');
const { BoltPool, advanceBolts } = require('../.test-build/gameplay/EnemyBolts');
const { ShotPool } = require('../.test-build/gameplay/ShotPool');
const allocations = require('../.test-build/gameplay/ProjectileAllocations');

test('particle admission does not erase rejected matter or cull in-flight debris on tier change', () => {
  const sim = new SimulationEngine(64, 64), p = sim.particles;
  sim.world.set(20, 20, ICE);
  p.spark(8, 8, 1, 0, 12);
  p.setBudget(0);
  assert.equal(p.count, 1);
  assert.equal(p.lift(20 * 64 + 20, 0, 1), false);
  assert.equal(sim.world.mat[20 * 64 + 20], ICE);
  p.setBudget(4096);
  assert.equal(p.lift(20 * 64 + 20, 0, 1), true);
  assert.equal(sim.world.mat[20 * 64 + 20], AIR);
});

test('shatter scratch respects edge clipping and excludes disconnected crystal islands', () => {
  const s = new SimulationEngine(64, 64);
  for (let y=0; y<4; y++) for (let x=0; x<7; x++) s.world.set(x,y,ICE);
  s.world.set(8,2,ICE);
  assert.equal(s.explosions.shatter(0,0,24),28);
  assert.equal(s.world.mat[8 + 2 * 64],ICE);
  assert.equal(s.explosions.shatter(8,2,24),1);
});

test('wand trail ring compaction preserves live glow order and capacity', () => {
  const fx = new WandGlowPool();
  for (let i=0; i<4200; i++) fx.add(i,0,20,49,99,i%2+1);
  assert.equal(fx.count,4096);
  fx.tick();
  const xs = [];
  fx.emit(x => xs.push(x));
  assert.equal(xs.length,2048);
  assert.ok(xs.every((x,i) => x===1+2*i));
  fx.tick(); assert.equal(fx.count,0);
});

test('warm shot/bolt slots recycle with stale hit references cleared and scoped allocations counted', () => {
  const sp = new ShotPool(), ap = new BoltPool(), prev = allocations.hotPathAllocations;
  const shot = sp.take();
  shot.pierced.add({});
  shot.sprayHits=sp.spraySet();
  sp.release(shot);
  assert.equal(sp.take(),shot);
  assert.equal(shot.pierced.size,0);
  assert.equal(shot.sprayHits,undefined);
  assert.equal(allocations.hotPathAllocations-prev,3);
  const active = ap.active, s = new SimulationEngine(64,64);
  ap.fire(-10,10,-1,0,false);
  const bolt = active[0];
  assert.equal(advanceBolts(s,{dead:true},active,0,ap),active);
  assert.equal(active.length,0);
  ap.fire(10,10,1,0,true); assert.equal(active[0],bolt);
});
