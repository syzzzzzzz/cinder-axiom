const test=require('node:test'),assert=require('node:assert/strict');
const {PuzzleEntities}=require('../.test-build/puzzle/PuzzleEntities');
const {SimulationEngine}=require('../.test-build/core/SimulationEngine');
const M=require('../.test-build/core/materials');
const sensor=(rule,rest={})=>({id:rule,label:rule,x:10,y:10,w:20,h:20,threshold:1,rule,...rest});
test('collection, quench, heat sink and reversible occupancy use current cells',()=>{
 const sim=new SimulationEngine(48,48),w=sim.world;w.set(12,12,M.METAL);
 const ent=new PuzzleEntities(sim,{embers:[{x:16,y:16}],thermostats:[{x:11,y:11,w:3,h:3,temperature:5}],sensors:[sensor('COLLECT_MAT',{targetMat:M.WATER}),sensor('EXTINGUISH_AREA',{threshold:0})]});
 assert.equal(w.temp[12*48+12],5);assert.equal(ent.won,false);assert.equal(ent.sensors[1].currentCount,1);
 for(let i=0;i<50;i++)ent.step();assert.equal(ent.embers[0].out,false);
 w.set(15,16,M.WATER);ent.step();assert.equal(ent.won,true);assert.equal(ent.sensors[0].currentCount,1);
 w.set(15,16,M.AIR);ent.step();assert.equal(ent.won,false);assert.equal(ent.embers[0].out,true);
});
test('real fast crystal debris strikes core and triggers explosion',()=>{
 const sim=new SimulationEngine(48,48);const ent=new PuzzleEntities(sim,{cores:[{id:'c',x:22,y:22}],sensors:[sensor('DESTROY_CORE')]});
 sim.world.set(14,22,M.CRYSTAL);assert.ok(sim.particles.lift(22*48+14,4,0));
 for(let i=0;i<5&&!ent.won;i++){sim.step();ent.step();}
 assert.equal(ent.won,true);assert.equal(sim.explosions.count,1);ent.dispose();assert.equal(sim.particles.onShardContact,undefined);
});
test('ball falls, floats when immersed, and is destroyed by actual lava',()=>{
 const sim=new SimulationEngine(48,48),e=new PuzzleEntities(sim,{balls:[{id:'b',x:22,y:18}],sensors:[sensor('ENTITY_GOAL',{entityId:'b',y:29,h:9})]});
 for(let x=0;x<48;x++)sim.world.set(x,36,M.STONE);
 for(let t=0;t<80;t++)e.step();assert.ok(Math.abs(e.balls[0].y-32)<.1);assert.equal(e.won,true);
 for(let y=14;y<36;y++)for(let x=15;x<31;x++)sim.world.set(x,y,M.WATER);
 for(let t=0;t<10;t++)e.step();assert.ok(e.balls[0].y<29);assert.equal(e.won,false);
 sim.world.set(Math.floor(e.balls[0].x),Math.floor(e.balls[0].y),M.LAVA);e.step();assert.equal(e.failed,true);
});
test('circle rolls down cell staircase only after its physical gate opens',()=>{
 const sim=new SimulationEngine(72,80),w=sim.world;for(let x=0;x<72;x++)for(let y=20+(x>>1);y<80;y++)w.set(x,y,M.STONE);
 for(let y=17;y<40;y++)w.set(30,y,M.WOOD);
 const e=new PuzzleEntities(sim,{balls:[{id:'b',x:11,y:14}],sensors:[sensor('ENTITY_GOAL',{x:44,w:22,y:0,h:79})]});
 for(let t=0;t<180;t++)e.step();assert.ok(e.balls[0].x<30);assert.equal(e.won,false);
 for(let y=17;y<40;y++)w.set(30,y,M.AIR);
 for(let t=0;t<100&&!e.won;t++)e.step();assert.equal(e.won,true);
});
test('steam condenser ignores an adjacent flame and reacts to a real vapor pixel',()=>{
 const sim=new SimulationEngine(48,48),e=new PuzzleEntities(sim,{cores:[{id:'c',x:20,y:20,trigger:'STEAM'}],sensors:[sensor('DESTROY_CORE')]});
 sim.world.set(19,21,M.FIRE);e.step();assert.equal(e.won,false);sim.world.set(20,17,M.STEAM);e.step();assert.equal(e.won,true);
});
