const test=require('node:test'),a=require('node:assert/strict');
const M=require('../.test-build/core/materials');
const {SimulationEngine}=require('../.test-build/core/SimulationEngine');
const {LightField}=require('../.test-build/render/LightField');
const k=(x,y)=>4*(y*M.W+x);
const unpack=n=>[n&255,(n>>>8)&255,(n>>>16)&255,n>>>24];
test('phase 4 stages exact top-origin RGBA, material opacity, and zero ambient alpha in air',()=>{
 const s=new SimulationEngine(),f=new LightField(s.world,s.particles),w=s.world;
 s.brush(19,7,0,M.WATER);s.brush(21,8,0,M.LAVA);s.brush(3,260,0,M.STONE);f.refresh();
 for(const [x,y] of [[0,0],[19,7],[21,8],[3,260]]){
  const i=k(x,y);
  a.deepEqual([...f.albedo.slice(i,i+4)],unpack(w.colorRGBA[i/4]));
  a.deepEqual([...f.meta.slice(i,i+4)],unpack(w.lightMetaRGBA[i/4]));
 }
 a.equal(f.meta[k(0,0)+3],0);a.ok(f.meta[k(19,7)+3]>0&&f.meta[k(19,7)+3]<255);
});
test('particle emissives do not alter simulation or overwrite occlusion and disappear after expiry',()=>{
 const s=new SimulationEngine(),f=new LightField(s.world,s.particles),w=s.world;
 s.brush(9,8,0,M.STONE);s.particles.spark(9.2,8.1,0,0,31);f.refresh();
 const i=k(9,8);
 a.ok(f.meta[i]>210);a.equal(f.meta[i+3],255);a.equal(w.lightMetaRGBA[i/4]&0xffffff,0);
 s.particles.clear();f.refresh();a.equal(f.meta[i],0);a.equal(f.meta[i+3],255);
});
test('burning and electric pixels temporarily add differently colored emission',()=>{
 const s=new SimulationEngine(),f=new LightField(s.world,s.particles);
 s.brush(5,5,0,M.WOOD);s.brush(5,5,0,M.FIRE);
 s.brush(8,8,0,M.METAL);s.brush(8,8,0,M.SPARK);f.refresh();
 a.ok(f.meta[k(5,5)]>f.meta[k(5,5)+2]);
 a.ok(f.meta[k(8,8)]<f.meta[k(8,8)+2]);
});
test('light bounds exclude inert water and cover both material and particle emitters',()=>{
 const s=new SimulationEngine(),f=new LightField(s.world,s.particles);
 s.brush(10,10,0,M.WATER);f.refresh();a.ok(f.bounds[0]>f.bounds[2]);
 s.brush(40,25,0,M.LAVA);s.particles.spark(77.2,14.1,0,0,31);f.refresh();
 a.deepEqual([...f.bounds],[40,14,78,26]);
});
test('camera crop samples distant backgrounds, crystal occlusion and world-space glow without wrapping',()=>{
 const {GridWorld}=require('../.test-build/core/GridWorld');const s=new SimulationEngine();
 const w=new GridWorld(825,520),f=new LightField(s.world,s.particles);f.setSource(w,s.particles);
 w.set(701,429,M.CRYSTAL);w.bgColorRGBA[430*w.width+700]=0xff654321;
 s.particles.spark(704,432,0,0,31);f.refresh(335,245);
 a.equal(f.meta[k(366,184)+3],28);a.deepEqual([...f.albedo.slice(k(365,185),k(365,185)+4)],[33,67,101,255]);
 a.ok(f.meta[k(369,187)]>200);f.emit(699,445,199,0,0);a.equal(f.meta[k(364,200)],199);
 f.emit(0,0,255,255,255);a.equal(f.meta[0],0);
});
