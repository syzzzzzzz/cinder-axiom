const test = require('node:test');
const assert = require('node:assert/strict');
const root = process.env.MININOITA_TEST_BUILD || '../.test-build';
const { SimulationEngine } = require(root + '/core/SimulationEngine');
const { FrameClock } = require(root + '/game/FrameClock');
const { JuiceEffects } = require(root + '/ui/JuiceEffects');
const M = require(root + '/core/materials');

function setup(){
  const s = new SimulationEngine(112,96), j = new JuiceEffects(), clock = new FrameClock();
  for(let x=0;x<112;x++) s.world.set(x,94,M.CERAMIC);
  s.airflow.couplingEnabled=false;
  s.world.set(40,40,M.GLASS);
  assert.ok(s.particles.lift(40*s.world.width+40,0,.5));
  s.particles.spark(50.5,40.5,1,-.7,24);
  const fragment=s.particles.active[0], spark=s.particles.active[1];
  s.explosions.onImpact = (kind,x,y,force) => j.impact(kind,x,y,force);
  j.frame(100,32,50);
  // Production blast callback, at a separate empty position so the sampled material is not consumed.
  s.explodeFromSpell(20,20,14,3);
  assert.ok(j.hitStopped);
  let now=100;
  const frame=(dt,modal=false)=>{
    now+=dt;
    j.frame(now,32,50);
    const ticks=clock.advance(dt,1,()=>modal||j.hitStopped,()=>s.step());
    return {now,ticks,t:s.ticks,halt:j.hitStopped,fragmentY:s.particles.y[fragment],sparkLife:s.particles.life[spark]};
  };
  return {s,j,frame};
}
test('a low-FPS blast does not freeze material particles for entire subsequent rendered frames',()=>{
  const q=setup(), base=q.s.ticks;
  const a=q.frame(400), b=q.frame(400);
  console.log('SLOW_RAF',JSON.stringify({a,b}));
  assert.equal(a.halt,false,'first RAF after elapsed wall-clock ceiling must resume');
  assert.ok(a.ticks>0 && a.t>base);
  assert.ok(b.fragmentY>a.fragmentY && b.sparkLife<a.sparkLife,'real detached grain and ember resume');
  assert.ok(q.s.particles.count>0);
});
test('normal impact still gives four display frames of hit-stop, without advancing physics',()=>{
  const q=setup();
  for(let i=0;i<4;i++){
    const a=q.frame(1000/60);
    assert.equal(a.halt,true);
    assert.equal(a.ticks,0);
    assert.equal(a.sparkLife,24);
  }
  const after=q.frame(1000/60);
  assert.ok(after.ticks===1&&!after.halt);
});
test('a paused or modal frame remains stopped even after the cosmetic ceiling',()=>{
  const q=setup(), base=q.s.ticks;
  assert.equal(q.frame(350,true).ticks,0);
  assert.equal(q.s.ticks,base);
  assert.equal(q.frame(120,true).ticks,0);
  const resumed=q.frame(1000/60);
  assert.equal(resumed.ticks,1);
  q.j.reset();
  assert.equal(q.j.hitStopped,false);
});

test('wall-clock stop deadline cannot enter the saved host graph or revive a stale pause after cold restore',()=>{
  const {packDungeonGraph,unpackDungeonGraph}=require(root+'/game/DungeonStateGraph');
  const q=setup(), types=[{id:'juice',prototype:JuiceEffects.prototype}];
  const raw=packDungeonGraph({juice:q.j},types,{});
  const restored=unpackDungeonGraph(raw.descriptor,raw.data,types,{}).juice;
  assert.ok(restored.hitStopped,'legacy visual state lane still decoded');
  assert.ok(!Object.hasOwn(restored,'stopUntil'),'no new clock state in the checkpoint envelope');
  const packet=packDungeonGraph({juice:restored},types,{});
  assert.deepEqual(packet.descriptor,raw.descriptor);
  assert.deepEqual(packet.data,raw.data);
  restored.frame(16,32,50); // A fresh browser has its own monotonic time domain.
  assert.equal(restored.hitStopped,false,'expired presentation freeze must not resume after loading');
  assert.equal(q.s.ticks,0,'the snapshot-only roundtrip does not advance simulation');
});
