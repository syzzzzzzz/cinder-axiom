const {test}=require('node:test');
const assert=require('node:assert/strict');
const M=require('../.test-build/core/materials');
const {SimulationEngine}=require('../.test-build/core/SimulationEngine');
const {LightField}=require('../.test-build/render/LightField');
const {RigidBodySystem}=require('../.test-build/physics/RigidBody2D');
const {thermalEmissionRGB}=require('../.test-build/render/ThermalEmission');
const {seedMenuScene,stepMenuScene}=require('../.test-build/ui/MenuScene');

test('thermal source is bounded, monotone per channel and has no hard glow threshold',()=>{
 let old=[0,0,0];
 for(let t=0;t<=2250;t++){
  const ink=thermalEmissionRGB(t);
  const rgb=[ink&255,(ink>>>8)&255,(ink>>>16)&255];
  for(let j=0;j<3;j++)assert.ok(rgb[j]>=old[j]&&rgb[j]-old[j]<=2,{t,rgb,old});
  old=rgb;
 }
 assert.equal(thermalEmissionRGB(20),0);
 assert.ok((thermalEmissionRGB(1100)&255)>200);
});

test('a hot opaque cooled shell emits continuously but the same cold shell cannot emit or transmit',()=>{
 const sim=new SimulationEngine(64,64);sim.clear();const w=sim.world;
 const x=21,y=36,i=x+y*w.width;
 const f=new LightField(w,sim.particles);f.resize(64,64);
 w.set(x,y,M.OBSIDIAN);
 for(const temp of [1120,1100,1050,950,800,650,525,20]){
  w.temp[i]=temp;f.refresh();
  const color=thermalEmissionRGB(temp);
  assert.deepEqual(Array.from(f.meta.slice(4*i,4*i+4)),[color&255,(color>>>8)&255,(color>>>16)&255,255]);
 }
 w.set(x,y,M.LAVA);w.temp[i]=950;f.refresh();
 assert.equal(f.meta[4*i],thermalEmissionRGB(950)&255);
 assert.equal(f.meta[4*i+3],M.meta(M.LAVA)>>>24);
});

test('hot shell keeps its measured light when transferred from cells into a real rigid body',()=>{
 const sim=new SimulationEngine(64,64);sim.clear();const w=sim.world,indices=[];
 for(let y=20;y<24;y++)for(let x=17;x<23;x++){
  w.set(x,y,M.OBSIDIAN);const i=x+y*w.width;w.temp[i]=940;indices.push(i);
 }
 const f=new LightField(w,sim.particles),rigid=new RigidBodySystem(w,sim.dirty);
 f.resize(64,64);f.refresh();
 const at=indices[0]*4, before=[...f.meta.slice(at,at+4)];
 assert.ok(before[0]>30);assert.equal(before[3],255);
 assert.ok(rigid.extract(indices)>0);
 f.setRigidSource(rigid);f.refresh();
 assert.deepEqual([...f.meta.slice(at,at+4)],before);
});

test('staggered magma inlet never rewrites existing matter or its enthalpy',()=>{
 const sim=new SimulationEngine();seedMenuScene(sim);const w=sim.world;
 w.set(345,211,M.OBSIDIAN);w.temp[211*w.width+345]=920;
 w.set(349,211,M.WATER);w.temp[211*w.width+349]=45;
 stepMenuScene(sim);
 assert.equal(w.mat[211*w.width+345],M.OBSIDIAN);assert.equal(w.temp[211*w.width+345],920);
 assert.equal(w.mat[211*w.width+349],M.WATER);assert.equal(w.temp[211*w.width+349],45);
 assert.equal(w.mat[211*w.width+353],M.LAVA);
});
