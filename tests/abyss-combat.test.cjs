const test=require('node:test'),assert=require('node:assert/strict');
const {SimulationEngine}=require('../.test-build/core/SimulationEngine');
const {Player,pixelAABBBlocked}=require('../.test-build/gameplay/Player');
const {Wands}=require('../.test-build/gameplay/Wands');
const {Enemies,enemyLineOfSight}=require('../.test-build/gameplay/Enemies');
const M=require('../.test-build/core/materials');
test('deep interior has world-space collision, optical sight and a working starter drill',()=>{
 const s=new SimulationEngine(800,480),w=new Wands();
 for(let y=301;y<=304;y++)s.world.set(650,y,M.ICE);
 s.registerWeakPoint(650,301,1,4);
 assert.ok(pixelAABBBlocked(s,650,301,1,1));assert.ok(enemyLineOfSight(s,650,311,650,298));
 w.startAbyssKit();assert.equal(w.slots.length,2);w.select(1);
 w.step(s,650.5,311.5,650.5,290.5,true);
 for(let t=0;t<12;t++)s.step();
 assert.equal(s.isBreachKill(650,330),true);assert.ok(s.world.mat.includes(M.WATER));
 s.world.set(650,299,M.STONE);assert.equal(enemyLineOfSight(s,650,311,650,298),false);
});
test('only a qualified indirect death receives three physical bounties',()=>{
 const loot=[];
 for(const cause of ['SPARK_BOLT','环境电弧','环境碎片']){
  const s=new SimulationEngine(650,400),p=new Player(),m=new Enemies();
  p.reset(2,2);s.world.set(540,210,M.WOOD);s.registerWeakPoint(540,210,1,1);s.markBreachSource(540,210,1);s.world.set(540,210,M.AIR);
  m.reset([{kind:'STONE_TURRET',x:540,y:260,elite:true}],'same',6);const e=m.targets[0];
  assert.ok(e.hp>70&&e.width>10);
  if(cause==='环境碎片'){assert.ok(!m.shardContact(540,260,.3,M.CRYSTAL));assert.ok(m.shardContact(540,260,6,M.CRYSTAL));}
  e.hurt(2000,cause);m.step(s,p);loot.push(m.coinCount);
  if(cause==='环境碎片')assert.equal(m.notices[0].text,'BREACH KILL! +3x GOLD');
  assert.ok(m.pickups.x[0]>500);
 }
 assert.equal(loot[1],2*loot[0]);assert.equal(loot[2],3*loot[0]);
});
test('shaft boards are one-way and an actual removed board stops supporting the player',()=>{
 const {registerOneWayPlatforms}=require('../.test-build/gameplay/Player');
 const s=new SimulationEngine(104,102),p=new Player();p.reset(43,62);
 for(let x=35;x<60;x++)s.world.set(x,52,M.WOOD);
 registerOneWayPlatforms(s.world,[{x:35,y:52,width:25,height:1}]);
 const step=thrust=>p.step(s,{left:false,right:false,thrust});
 for(let i=0;i<20;i++)step(true);
 assert.ok(p.y+p.height<52);
 for(let i=0;i<75;i++)step(false);
 assert.ok(p.grounded&&Math.abs(p.y+p.height-52)<.2);
 for(let x=35;x<60;x++)s.world.set(x,52,M.AIR);
 for(let i=0;i<16;i++)step(false);
 assert.ok(p.y>52);
});
test('a fireball striking the underside of an ice plug melts through before the blast',()=>{
 const s=new SimulationEngine(110,100),w=new Wands();
 for(let y=30;y<34;y++)for(let x=35;x<65;x++)s.world.set(x,y,M.ICE);
 s.registerWeakPoint(35,30,30,4);w.startAbyssKit();w.configure(0,'NONE','FIREBALL');
 for(let n=0;n<15;n++)w.step(s,50,54,50,20,n===0);
 assert.ok(s.isBreachKill(50,57));assert.ok(s.world.mat.reduce((n,v)=>n+(v===M.WATER),0)>10);
});
