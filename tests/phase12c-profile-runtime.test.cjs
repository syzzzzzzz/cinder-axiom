const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const root=process.env.MININOITA_TEST_BUILD||path.resolve(__dirname,'../.test-build');
const load=id=>require(path.join(root,id));
const {QUALITY_PROFILES:profiles,effectiveProfile}=load('perf/QualityProfiles');
const {RigidBodySystem}=load('physics/RigidBody2D');
const {SimulationEngine}=load('core/SimulationEngine');
const {STONE}=load('core/materials');

test('boot quality controls budgets, real fractional probe lattices, secondary light and physics cadence',()=>{
  const projected=Object.values(profiles).map(p=>[p.rcScale,p.multiBounce,p.ssrSteps,
    p.postProcessing,60/p.fieldStride,p.rigidBudget,p.particleBudget,p.sleepTicks]);
  assert.deepEqual(projected,[
    [1,true,24,true,60,128,4096,90],
    [1,true,8,true,60,20,4096,90],
    [.75,false,0,true,30,12,2048,55],
    [.5,false,0,false,30,6,1024,40],
  ]);
  assert.equal(effectiveProfile('HIGH',0,false),profiles.HIGH);
  assert.equal(effectiveProfile('HIGH',2,false),profiles.LOW);
  assert.equal(effectiveProfile('HIGH',2,true),profiles.HIGH);
});

test('128 active rigid bodies survive a downgrade; oversubscribed fragments remain real static matter',()=>{
  const sim=new SimulationEngine(1060,40), w=sim.world, system=new RigidBodySystem(w,sim.dirty);
  function extract(k){
    const cells=[];
    for(let y=5;y<9;y++)for(let j=0;j<6;j++){
      const x=3+8*k+j;
      w.set(x,y,STONE);
      cells.push(y*w.width+x);
    }
    return system.extract(cells);
  }
  system.setBudget(profiles.ULTRA.rigidBudget);
  for(let i=0;i<128;i++)assert.ok(extract(i)>0);
  assert.equal(extract(128),-1);
  system.setBudget(profiles.LOW.rigidBudget);
  assert.equal(system.count,128);
  assert.equal(extract(129),-1);
  assert.equal(w.mat[5*w.width+3+8*129],STONE);
});

test('aggressive sleep keeps active neighbour propagation intact across budget changes',()=>{
  const sim=new SimulationEngine(192,64), c=sim.chunks;
  c.setSleepDelay(profiles.LOW.sleepTicks);
  for(let i=0;i<40;i++)c.advance();
  assert.equal(c.sleepingChunkRatio,1);
  c.wakePixel(63,12);
  assert.ok(c.isAwake(66,12));assert.equal(c.isAwake(130,12),false);
  c.setSleepDelay(profiles.ULTRA.sleepTicks);
  c.advance();c.wakePixel(65,12);
  assert.ok(c.isAwake(130,12));
});
