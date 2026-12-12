const test=require('node:test'),assert=require('node:assert/strict');
const {SimulationEngine}=require('../.test-build/core/SimulationEngine'),M=require('../.test-build/core/materials');
test('expanded vertical simulation wakes a sleeping headwater and propagates it through chunk seams',()=>{
 const s=new SimulationEngine(1600,960),w=s.world;
 s.setActiveWindow(0,480,320,660);
 const x=1080;for(let y=240;y<248;y++)for(let dx=0;dx<3;dx++)w.set(x+dx,y,M.WATER);
 s.dirty.paint(x,248);s.step();assert.equal(w.mat[240*w.width+x],M.WATER);
 s.setActiveWindow(920,540,1240,720); // topmost active y=200; source is 300 px above camera
 for(let n=0;n<310;n++)s.step();
 let fallen=0;for(let y=540;y<590;y++)for(let dx=-12;dx<15;dx++)fallen+=w.mat[y*w.width+x+dx]===M.WATER;
 assert.equal(fallen,24);
});
test('breach reward requires a true opening, player attribution, relative position and a live timestamp',()=>{
 const s=new SimulationEngine(),w=s.world;for(let y=45;y<49;y++)for(let x=82;x<108;x++)w.set(x,y,M.WOOD);
 s.registerWeakPoint(82,45,26,4);s.markBreachSource(90,45,4);
 for(let y=45;y<48;y++)w.set(90,y,M.AIR);
 assert.equal(s.isBreachKill(90,90),false);
 w.set(90,48,M.AIR);assert.ok(s.isBreachKill(90,90));assert.equal(s.isBreachKill(90,30),false);assert.equal(s.isBreachKill(215,90),false);
 s.ticks+=481;assert.equal(s.isBreachKill(90,90),false);
});
