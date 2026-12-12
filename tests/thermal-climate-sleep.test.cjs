const test = require('node:test');
const assert = require('node:assert/strict');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { configureDepthGradient } = require('../.test-build/gameplay/BiomeClimate');
const M = require('../.test-build/core/materials');
const value = (w, i) => w.temp[i]+w.tempFraction[i];

test('quiet climate backoff: subdegree updates do not renew CA residency; input and camera wake locally', () => {
  const s = new SimulationEngine(1024, 192), w = s.world;
  configureDepthGradient(s, 1, 'MINES');
  s.setActiveWindow(20,0,120,120);
  for (let n=0;n<180;n++) s.step();
  assert.equal(s.chunks.activeChunks,0);
  assert.ok(s.thermal.visitedCells<0.12*w.size);
  // Both windows have real ambient drift. Camera motion must not wake the entire tower.
  s.setActiveWindow(740,0,840,120);
  assert.ok(s.chunks.activeChunks>0 && s.chunks.activeChunks<s.chunks.dirty.length);
  s.step();
  for (let n=0;n<95;n++) s.step();
  assert.equal(s.chunks.activeChunks,0);
  const i=64*w.width+800;
  w.set(800,64,M.METAL);
  s.thermal.depositEnergy(800,64,2000);
  assert.ok(s.chunks.isAwake(800,64) && !s.chunks.isAwake(0,0));
  const hot=value(w,i);
  s.step();
  assert.ok(value(w,i)<hot && value(w,i-1)>20,'exchange starts immediately, even before climate poll');
});

test('deferred gas relaxation agrees with exact fixed-tick reservoir; new heat has no prehistory', () => {
  const s = new SimulationEngine(384,64), w = s.world, g=configureDepthGradient(s,2,'MINES');
  s.thermal.setDiffusionEnabled(false);
  const i=20*w.width+177, a=g.temperature[20];
  for(let n=0;n<120;n++) s.thermal.step();
  // The optical setter settles old gas first, then deposits the requested energy.
  s.thermal.depositEnergy(177,20,60*M.heatCapacity[M.AIR]);
  const old=a+(20-a)*0.996**120;
  assert.ok(Math.abs(value(w,i)-old-60)<1e-4);
  s.thermal.step();
  assert.ok(Math.abs(value(w,i)-(a+(old+60-a)*0.996))<1e-4);
  // Newly painted AIR has not been warming since spawning the floor.
  w.set(177,20,M.AIR);
  s.thermal.step();
  assert.ok(Math.abs(value(w,i)-(20+(a-20)*0.004))<1e-5);
  // The climate must not directly heat a solid (conduction disabled).
  w.set(177,20,M.STONE);
  for(let n=0;n<65;n++) s.thermal.step();
  assert.equal(value(w,i),20);
});

test('sleeping macro seam: a real heat pulse conserves energy in dissimilar solids across x=64', () => {
  const s=new SimulationEngine(128,16), w=s.world;
  for(let y=0;y<w.height;y++) for(let x=0;x<w.width;x++) w.set(x,y,x<64?M.METAL:M.GLASS);
  configureDepthGradient(s,5,'FOUNDRY');
  const energy=()=>w.mat.reduce((sum,m,i)=>sum+value(w,i)*M.heatCapacity[m],0);
  for(let n=0;n<100;n++) {s.thermal.step();s.dirty.advance();}
  assert.equal(s.chunks.activeChunks,0);
  const initial=energy(), admitted=s.thermal.depositEnergy(63,8,700);
  s.thermal.step();
  assert.ok(value(w,8*w.width+64)>20);
  assert.ok(Math.abs(energy()-initial-admitted)<0.001);
});

test('raw late heat plus deferred forcing cannot wrap signed temperature', () => {
  const s=new SimulationEngine(512,32),w=s.world,g=configureDepthGradient(s,1500,'FOUNDRY');
  s.thermal.setDiffusionEnabled(false);
  // Observe the old gas, then leave its entire region outside the camera halo.
  s.thermal.step();
  for(let n=0;n<80;n++) s.thermal.step(256,0,511,31);
  w.temp[0]=32760;
  s.thermal.active.rect(0,0,0,0);
  s.thermal.step();
  assert.ok(g.temperature[0]===32000 && value(w,0)>32000 && value(w,0)<=32767);
});

test('reservoir dead band retains fractional energy; it does not snap gas to ambient', () => {
  const s=new SimulationEngine(16,16),w=s.world;
  configureDepthGradient(s,1,'MINES');
  w.temp.fill(18);w.tempFraction.fill(0.125);
  for(let n=0;n<400;n++){s.thermal.step();s.dirty.advance();}
  assert.equal(w.temp[0],18);assert.equal(w.tempFraction[0],0.125);
  assert.equal(s.chunks.activeChunks,0);
});

test('weak paired solid conduction continues in sleeping CA macro; overlapping external input wakes it', () => {
  const s=new SimulationEngine(32,16),w=s.world;
  for(let y=0;y<16;y++) for(let x=0;x<32;x++) w.set(x,y,M.METAL);
  configureDepthGradient(s,1,'MINES');
  for(let n=0;n<100;n++){s.thermal.step();s.dirty.advance();}
  assert.equal(s.chunks.activeChunks,0);
  w.tempFraction[0]=0.375;
  s.thermal.active.rect(0,0,0,0,false);
  s.thermal.step();
  assert.ok(value(w,0)<20.375 && value(w,1)>20);
  assert.equal(s.chunks.activeChunks,0);
  assert.ok(s.thermal.active.count);
  s.thermal.active.rect(0,0,0,0);
  assert.equal(s.chunks.activeChunks,1);
});

test('known stencil bounds wake just their intersected macros; a later full edit still wakes its Moore ring',()=>{
  const {ChunkGrid}=require('../.test-build/core/ChunkGrid');
  const c=new ChunkGrid(320,320);
  for(let n=0;n<90;n++) c.advance();
  c.wakeFootprint(127,130,129,134);
  assert.equal(c.activeChunks,2);
  assert.ok(c.isAwake(126,130) && c.isAwake(129,130) && !c.isAwake(128,125));
  c.wakePixel(130,134);
  assert.equal(c.activeChunks,9);
});

test('Depth 5 Foundry sleeping climate still heats AIR and boils clean water through conduction', () => {
  const s=new SimulationEngine(32,32),w=s.world;
  const climate=configureDepthGradient(s,5,'FOUNDRY');
  w.set(16,16,M.WATER);
  const i=16*w.width+16;
  let plateau=false, tick=0;
  for(; tick<1800 && w.mat[i]===M.WATER; tick++){
    s.thermal.step();s.dirty.advance();
    if(w.phaseHeat[i]>0 && Math.abs(value(w,i)-(M.boilPoint[M.WATER]+climate.boilingRise[16]))<0.01)plateau=true;
  }
  assert.ok(plateau,'geothermal field must pay latent heat at the pressure-shifted threshold');
  assert.equal(w.mat[i],M.STEAM);
  assert.ok(s.chunks.isAwake(16,16),'physical phase change wakes the local CA');
});
