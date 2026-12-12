const test=require('node:test'), assert=require('node:assert/strict');
const M=require('../.test-build/core/materials');
const { Wands }=require('../.test-build/gameplay/Wands');
const { RoguelikeRun }=require('../.test-build/gameplay/RoguelikeRun');
const { SimulationEngine }=require('../.test-build/core/SimulationEngine');
const { equipArchetype }=require('../.test-build/progression/Archetypes');
function testKit(id,slot) {
  const s=new SimulationEngine(220,100),r=new RoguelikeRun(),w=new Wands(); r.start('role-fixture');
  assert.ok(equipArchetype(r,w,id,42,false)); w.select(slot);
  for(let y=0;y<100;y++) s.world.set(110,y,M.STONE);
  return {s,r,w,step:(fire=false)=>w.step(s,36,49,115,49,fire)};
}
test('role swaps exchange the starting bottle, never accumulate a stack',()=>{
  const {w,r}=testKit('DEMOLITIONIST',0);
  assert.equal(r.anvil.bottles.OIL,1); assert.equal(w.slots.length,2);
  assert.equal(equipArchetype(r,w,'BACKDRAFT_PYRO',0,false),false);
  assert.equal(r.anvil.bottles.OIL,1);
  assert.ok(equipArchetype(r,w,'CRYO_ARCHITECT',6,false));
  assert.equal(r.anvil.bottles.OIL,0); assert.equal(r.anvil.bottles.CRYO_GEL,1);
  assert.ok(equipArchetype(r,w,'CRYO_ARCHITECT',6,false)); assert.equal(r.anvil.bottles.CRYO_GEL,1);
});
test('mud impact launches real crystal fragments and tar-web secondary pays once per volley',()=>{
  const cryo=testKit('CRYO_ARCHITECT',1);
  cryo.step(true); for(let i=0;i<90;i++)cryo.step();
  assert.ok(cryo.s.particles.count>=3);
  assert.ok(cryo.s.particles.active.slice(0,cryo.s.particles.count).some(i=>cryo.s.particles.mat[i]===M.CRYSTAL));
  const pyro=testKit('BACKDRAFT_PYRO',0);
  pyro.step(true); for(let i=0;i<100;i++)pyro.step();
  const liquid=pyro.s.world.mat.reduce((n,m)=>n+(m===M.ETHER),0);
  assert.ok(liquid>0 && liquid<=27,'one attached ether-bomb, not eighteen');
});
test('timed spark leaves a delayed burst; high pressure launches a faster actual water carrier',()=>{
  const flame=testKit('BACKDRAFT_PYRO',1);flame.step(true);
  for(let i=0;i<27;i++)flame.step(); assert.equal(flame.s.particles.count,0);
  for(let i=0;i<48;i++)flame.step(); assert.ok(flame.s.particles.count>=5);
  const prism=testKit('PRISM_ARCANIST',1);prism.step(true);assert.ok(prism.w.moving[0].vx>4);
});
test('a pocket starter bottle is physically thrown once, not duplicated or painted beyond a wall',()=>{
  const {throwPocketBottle}=require('../.test-build/gameplay/PocketBottle');
  const {s,r}=testKit('DEMOLITIONIST',0);
  const fake={sim:s,run:r,wizard:{player:{x:30,y:42,width:6,height:12,dead:false},aimX:109,aimY:48}};
  assert.ok(throwPocketBottle(fake));
  assert.equal(r.anvil.bottles.OIL,0); assert.equal(throwPocketBottle(fake),false);
  const ids=Array.from(s.particles.active.slice(0,s.particles.count));
  assert.ok(ids.length>=8 && ids.every(i=>s.particles.mat[i]===M.OIL));
});
