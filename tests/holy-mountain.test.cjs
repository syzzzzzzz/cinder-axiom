const assert = require('node:assert/strict');
const { test } = require('node:test');
const M = require('../.test-build/core/materials');
const { dungeon, resume } = require('./expedition.cjs');
const { canBuild, changeAtBench } = require('../.test-build/gameplay/DungeonRigging');
const { activeMarket, carryGood, refreshCost, raid } = require('../.test-build/gameplay/HolyMarket');
const { contractPreview } = require('../.test-build/gameplay/HolyMountain');
const { QUICK_PROGRAMS } = require('../.test-build/gameplay/WandProgram');
const { addPart } = require('../.test-build/gameplay/PartsInventory');

function arrival() {
  const d = dungeon(), p = d.wizard.player;
  p.x = d.layout.exit.x;
  p.y = d.layout.exit.y;
  assert.ok(d.enter());
  assert.equal(d.run.state,'rest');
  assert.ok(d.visitMountain());
  assert.equal(d.run.state,'playing');
  assert.equal(d.tower.title,'圣山 · 风铸回廊');
  assert.equal(activeMarket(d).goods.length,3);
  assert.ok(!d.visitMountain());
  return d;
}

test('Holy Mountain: editable frame and program; priced goods, refresh, healing, pact and single visit', async () => {
  const d = arrival(), p = d.wizard.player, m = activeMarket(d);
  assert.ok(canBuild(d));
  for (const [slot, id] of Object.entries({CHASSIS:'rail', FIELD_MOD:'flux', COUPLER:'vent', PAYLOAD:'mercury'})) {
    addPart(d.run.parts,id);
    assert.ok(changeAtBench(d,0,slot,id));
  }
  assert.ok(d.wizard.wands.installProgram(2,QUICK_PROGRAMS.arc));
  d.run.gold = 200;
  for (const q of m.goods) {
    p.x = q.x-3;
    const before = d.run.gold;
    assert.ok(d.enter());
    assert.ok(q.sold);
    assert.equal(d.run.gold,before-q.price);
    assert.ok(!d.enter());
  }
  const price = refreshCost(d,m);
  p.x = 267;
  assert.ok(d.enter());
  assert.ok(refreshCost(d,m)>price);
  assert.ok(m.goods.every(q => !q.sold));
  p.hp = 20;
  p.x = 310;
  p.y = 193;
  d.step();
  assert.equal(p.hp,p.maxHp);
  p.x = 377;
  p.y = 188;
  assert.ok(contractPreview(d));
  assert.ok(d.enter());
  assert.equal(d.run.expedition.bonusDepth,2);
  assert.equal(d.run.nextPlan().mutatorIds.length,1);
  p.x = d.layout.exit.x;
  assert.ok(d.enter());
  assert.equal(d.run.state,'rest');
  assert.ok(!d.visitMountain());
  assert.ok(d.run.choosePact(null));
  assert.equal(d.run.expedition.bonusDepth,0);
});
test('Sacrilege: real wall breach locks unpaid stock. Host cold load retains purchases and guardian', async () => {
  const d = arrival(), p = d.wizard.player, m = activeMarket(d);
  d.run.gold = 80;
  p.x = 157;
  assert.ok(d.enter());
  d.sim.world.set(15,180,M.AIR,true);
  d.step();
  assert.ok(m.locked);
  assert.equal(m.guardian.kind,'holy_mountain_guardian');
  p.x = 194;
  assert.ok(!d.enter());
  const fresh = await resume(d);
  const g = activeMarket(fresh).guardian;
  assert.deepEqual(activeMarket(fresh),m);
  const start = g.hp;
  g.hurt(20,'SPARK_BOLT');
  assert.ok(start-g.hp < 2);
  fresh.sim.world.set(g.x|0,g.y|0,M.BRINE,true);
  fresh.step();
  assert.equal(g.shield,0);
  g.hurt(200,'SPARK_BOLT');
  const before = fresh.run.gold;
  fresh.step();
  fresh.step();
  assert.equal(fresh.run.gold,before+85);
  assert.equal(fresh.run.expedition.guardians,1);
});
test('Theft: carrying goods and magnetic extraction trigger independently; paid shelves never trigger', () => {
  const d = arrival(), p = d.wizard.player, m = activeMarket(d);
  p.x = 157;
  assert.ok(carryGood(d));
  p.x = 118;
  d.step();
  assert.ok(m.locked);
  const d2 = arrival(), other = activeMarket(d2);
  d2.run.gold = 80;
  d2.wizard.player.x = 231;
  assert.ok(d2.enter());
  d2.wizard.player.x = 285;
  raid(d2,231,192,{FIELD_MOD:'magnet'});
  d2.step();
  assert.ok(!other.locked);
  d2.wizard.player.x = 90;
  raid(d2,157,192,{FIELD_MOD:'magnet'});
  d2.step();
  assert.ok(other.locked);
});
