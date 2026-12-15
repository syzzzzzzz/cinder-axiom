const test = require('node:test');
const assert = require('node:assert/strict');
const { Player } = require('../.test-build/gameplay/Player');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { IncidentTrail, loadedFailingGate, nearbyIgnition } = require('../.test-build/gameplay/IncidentTrail');
const { JuiceEffects } = require('../.test-build/ui/JuiceEffects');
const M = require('../.test-build/core/materials');
const idle = { left: false, right: false, thrust: false };
function player(hp) {
  const p = new Player();
  p.reset(25, 25);
  p.rogueFairness = true;
  p.hp = hp;
  return p;
}
test('one-shot protection blocks all sources for 36 simulation ticks, not draw frames', () => {
  const p = player(41), sim = new SimulationEngine();
  assert.ok(p.hurt(41, '碎晶'));
  assert.equal(p.hp, 1);
  assert.equal(p.heartbeat, 1);
  assert.ok(!p.hurt(99, '次生爆燃'));
  for (let i = 0; i < 35; i++) { p.step(sim, idle); assert.ok(!p.hurt(99, '酸蚀')); }
  p.step(sim, idle);
  assert.equal(p.heartbeat, 0);
  assert.ok(p.hurt(1, '酸蚀'));
  assert.ok(p.dead);
  assert.deepEqual(p.causalChain, ['碎晶（一血保护）', '酸蚀']);
});
test('strict 40% threshold; only intentional lava bypasses a lethal hit', () => {
  for (const [hp, cause, deliberate, expected] of [
    [40, '爆燃', false, 0], [41, '熔岩', false, 1], [41, '熔岩', true, 0], [41, '爆燃', true, 1],
  ]) {
    const p = player(hp);
    p.hurt(95, cause, deliberate);
    assert.equal(p.hp, expected);
  }
});
test('incident records expire exactly at two simulation seconds; no invented precursors', () => {
  const t = new IncidentTrail();
  t.record(10, 'oil', '沾油 68%'); t.record(11, 'jet', '喷气点燃');
  assert.deepEqual(t.recent(129), ['沾油 68%', '喷气点燃']);
  assert.deepEqual(t.recent(130), ['喷气点燃']);
  t.reset(); assert.deepEqual(t.recent(130), []);
});
test('warnings depend on actual nearby heat and damaged loaded overhead seals', () => {
  const w = new SimulationEngine().world;
  const g = { x: 50, y: 40, width: 4, height: 4 };
  for (let x = 50; x < 54; x++) for (let y = 40; y < 44; y++) w.set(x,y,M.WOOD);
  w.set(51,39,M.WATER);
  assert.ok(!loadedFailingGate(w,[g],52,60));
  w.set(51,42,M.AIR);
  assert.ok(loadedFailingGate(w,[g],52,60));
  assert.ok(!loadedFailingGate(w,[g],52,30));
  w.set(51,39,M.AIR);
  assert.ok(!loadedFailingGate(w,[g],52,60));
  w.set(74,55,M.FIRE);
  assert.ok(nearbyIgnition(w,70,55)); assert.ok(!nearbyIgnition(w,40,55));
});
test('roguelike death report is ready in 150ms, well inside quick restart window', () => {
  const j = new JuiceEffects(); j.frame(100,0,0); j.die(150);
  j.frame(249,0,0); assert.ok(!j.deathReportReady);
  j.frame(250,0,0); assert.ok(j.deathReportReady);
});
test('a real oily jet ignition records the stain first, and only close blasts enter the recap', () => {
  const p = player(40), sim = new SimulationEngine();
  p.stains.oiled = 68;
  for (let n = 0; n < 4; n++) p.step(sim, { ...idle, thrust: true });
  p.recordNearbyBlast(240, 140, 28);
  assert.deepEqual(p.causalChain, ['沾油 68%', '喷气火星点燃油污']);
  p.recordNearbyBlast(p.x + 7, p.y + 5, 18);
  p.hurt(80, '高速碎晶');
  assert.deepEqual(p.causalChain, ['沾油 68%', '喷气火星点燃油污', '身旁发生爆燃', '高速碎晶']);
});
