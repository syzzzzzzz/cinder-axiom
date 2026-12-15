const { test } = require('node:test');
const assert = require('node:assert/strict');
const M = require('../.test-build/core/materials');
const { dungeon, resume } = require('./expedition.cjs');
const { abyssBossAt } = require('../.test-build/gameplay/bosses/AbyssBossVariants');

test('Sluice, Ring and Well own separate geometry, independent of the two standard halls', () => {
  const d=dungeon('STRATA',7);
  const cycle=[7,8,11].map(n=>abyssBossAt(n));
  assert.deepEqual([15,16,19].map(n=>abyssBossAt(n)),cycle);
  assert.deepEqual(new Set([12,20,28].map(n=>abyssBossAt(n,'STRATA'))),new Set(cycle));
  const titles=new Set();
  for(const [n,arena,x,y,m] of [[7,'AbyssSluiceArena',742,415,M.WOOD],
      [8,'FissionRingArena',525,846,M.LAVA],[11,'CapacitorWellArena',576,200,M.COPPER]]){
    if(n!==7) d.jump(n);
    assert.equal(d.tower.arena,arena);
    assert.equal(d.boss.variantId,abyssBossAt(n));
    assert.equal(d.sim.world.mat[y*d.sim.world.width+x],m);
    titles.add(d.tower.title);
  }
  for(const n of [3,4]) {d.jump(n);assert.ok(!d.tower.arena && !titles.has(d.tower.title));}
});

test('Pascal pressure, relief, freezing, short and falling weights survive a cold restart',async()=>{
  const d=dungeon('FLOOD',7), b=d.boss,w=d.sim.world;
  const advance=(n)=>{for(let j=0;j<n;j++) b.step(d.wizard.player);};
  advance(150);
  assert.ok(b.events.hammers && b.events.floods && b.events.jets);
  b.damage(380,true);advance(3);
  assert.equal(b.phase,2);
  assert.ok(b.sealed && b.pressure>100);
  const pressure=b.pressure;
  w.set(593,860,M.AIR,true);advance(4);
  assert.ok(b.pressure<pressure && b.drains===1);
  w.temp[586*w.width+576]=-20;advance(4);
  assert.equal(b.frozen,1);
  w.flags[876*w.width+600]|=M.ELECTRIC;advance(4);
  assert.ok(b.shorted && !b.pressure);
  w.set(742,410,M.AIR,true);advance(10);
  const cold=await resume(d);
  assert.deepEqual(cold.boss.snapshot(),b.snapshot());
  for(let i=0;i<55;i++) cold.boss.step(cold.wizard.player);
  advance(55);
  assert.deepEqual(cold.boss.snapshot(),b.snapshot());
  assert.equal(b.events.impacts,1);
  assert.equal(b.phase,3);
  advance(300);assert.ok(b.events.implosions);
});
