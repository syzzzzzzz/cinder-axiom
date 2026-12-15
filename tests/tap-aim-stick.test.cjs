const test = require('node:test');
const assert = require('node:assert/strict');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { STONE, GLASS, AIR } = require('../.test-build/core/materials');
const { Enemy } = require('../.test-build/gameplay/EnemyBody');
const { PhysicalBoss } = require('../.test-build/gameplay/PhysicalBoss');
const { targetAngle } = require('../.test-build/gameplay/TargetAssist');
const { TouchLayoutStore, landscapeStick, inMoveZone } = require('../.test-build/input/TouchLayout');
const { TouchState } = require('../.test-build/input/TouchState');

test('tap aim accepts a near visible opponent, never a corpse, a covered one or a distant/off-screen target', () => {
  const sim = new SimulationEngine(288,128);
  const view = { x:24, y:16, width:245, height:110 };
  const p = { x:32, y:48, width:6, height:12, facing:1 };
  const hit = (x,y) => new Enemy('STONE_TURRET', x - 5, y - 6);
  const blocked = hit(61,53), open = hit(81,29), dead = hit(46,48);
  dead.hp = 0;
  const ignored = [dead, hit(209,34), hit(17,51), hit(33,11)];
  const aim = (...targets) => targetAngle(sim, view, p, targets);
  for (const cover of [STONE, GLASS]) {
    sim.world.set(55,53,cover);
    assert.equal(aim(...ignored, blocked, open), Math.atan2(-24,46));
  }
  sim.world.set(55,53,AIR);
  assert.equal(aim(...ignored, open, blocked),0);
  assert.equal(aim(hit(33,29),hit(65,41)),Math.atan2(-12,30),'small forward preference');
  p.facing = -1;
  assert.equal(aim(...ignored),Math.PI);
});

test('the real Faraday core can be acquired but terrain and defeat still exclude it', () => {
  const sim = new SimulationEngine(1600,960);
  const b = new PhysicalBoss(sim,true);
  const p = { x:b.x - 80, y:b.y + 21, width:6, height:12, facing:1 };
  const v = { x:b.x - 200, y:b.y - 100, width:400, height:200 };
  const aim = core => targetAngle(sim, v, p, [], core);
  assert.equal(aim(b.core), Math.atan2(-25.5,77.5));
  assert.equal(aim({ ...b.core, dead:true }),0);
  for (let y = b.y; y <= p.y + 5; y++) sim.world.set(b.x - 41,y,STONE);
  assert.equal(aim(b.core),0);
});

test('landscape stick shares editor anchors, stays inside the safe rail and never writes a finger position', () => {
  const cache = new Map();
  const storage = { getItem:k=>cache.get(k), setItem:(k,v)=>cache.set(k,v) };
  const store = new TouchLayoutStore(storage);
  store.update({ positions:{ stick:{x:16, y:67} } });
  const saved = new TouchLayoutStore(storage).get();
  for (const [w,h] of [[844,390],[915,412]]) {
    const g = landscapeStick(w,h,saved);
    assert.equal(g.x,w*16/100);
    assert.equal(g.y,h*67/100);
    const finger = { x:w*.28, y:h*.53 };
    assert.ok(inMoveZone(finger.x,finger.y,w,h));
    assert.ok(!inMoveZone(w/2,h/2,w,h));
    assert.ok(!inMoveZone(38,56,w,h));
    const floating = landscapeStick(w,h,saved,finger);
    assert.ok(floating.x+floating.size/2 <= w/4);
    assert.deepEqual(landscapeStick(w,h,saved),g);
    const state = new TouchState();
    state.start('stick',9,finger.x,finger.y);
    state.move(9,finger.x+200,finger.y,saved.radius,saved.deadzone);
    state.start('cast',15,w-42,h-98);
    state.end(15);
    assert.equal(state.axis,1);
    state.clear();
    assert.equal(state.axis,0);
  }
});
