const test = require('node:test');
const a = require('node:assert/strict');
const {W,H,AIR,STONE,SAND,WATER,WOOD,meta}=require('../.test-build/core/materials');
const {SimulationEngine}=require('../.test-build/core/SimulationEngine');
const {GridWorld}=require('../.test-build/core/GridWorld');
const {Rects}=require('../.test-build/core/DirtyChunkManager');
const fields=['mat','flags','life','temp','colorRGBA','lightMetaRGBA'];
const at=(x,y)=>y*W+x;
test('480×270; SoA defaults and material metadata',()=>{
 const w=new GridWorld(); a.equal(w.mat.length,W*H); a.equal(w.temp[at(479,269)],20);
 a.ok(w.mat instanceof Uint8Array && w.flags instanceof Uint8Array && w.life instanceof Uint8Array && w.temp instanceof Int16Array && w.colorRGBA instanceof Uint32Array && w.lightMetaRGBA instanceof Uint32Array);
 w.set(8,8,WOOD); a.equal(w.lightMetaRGBA[at(8,8)],meta(WOOD)>>>0); a.equal(w.lightMetaRGBA[0],0);
});
test('swap transports all six fields',()=>{
 const w=new GridWorld();w.set(0,0,SAND);w.set(1,0,WATER);
 w.flags[0]=6;w.flags[1]=4;w.life[0]=3;w.life[1]=2;w.temp[0]=64;w.temp[1]=-12;
 const before=fields.map(k=>[w[k][0],w[k][1]]);w.swap(0,1);
 a.deepEqual(fields.map(k=>[w[k][1],w[k][0]]),before);
});
test('clipped dirty rectangles wake neighbors at chunk corner',()=>{
 const s=new SimulationEngine();s.dirty.paint(15,15);a.equal(s.dirty.curr.count,4);
 s.dirty.touch(479,269);s.dirty.advance();a.equal(s.dirty.curr.count,1);a.equal(s.dirty.next.count,0);
 const r=new Rects();r.rect(-2,-2,1,1);a.equal(r.count,1);a.equal(r.x0[0],0);
});
test('sand falls one row and keeps particle tint',()=>{
 const s=new SimulationEngine();s.brush(10,15,0,SAND);const c=s.world.colorRGBA[at(10,15)];
 s.step();a.equal(s.world.mat[at(10,17)],AIR);
 a.equal(s.world.mat[at(10,16)],SAND);a.equal(s.world.colorRGBA[at(10,16)],c);
 s.step();a.equal(s.world.mat[at(10,17)],SAND);
});
test('sand displaces water, preserves both and respects stepClock',()=>{
 const s=new SimulationEngine(),w=s.world;
 for(let i=20;i<=24;i++){w.set(i,22,STONE);w.set(i,23,STONE);}
 w.set(21,21,STONE);w.set(23,21,STONE);
 s.brush(22,21,0,WATER);s.brush(22,20,0,SAND);
 w.temp[at(22,21)]=37;s.step();a.equal(w.mat[at(22,21)],SAND);a.equal(w.mat[at(22,20)],WATER);a.equal(w.temp[at(22,20)],37);
});
test('dispersion limits horizontal movement and writes momentum',()=>{
 const s=new SimulationEngine(),w=s.world;
 const y=H-1,x=45;s.dispersion=3;s.brush(x,y,0,WATER);s.step();
 const j=w.mat.findIndex(m=>m===WATER);a.equal(Math.abs(j-at(x,y)),3);a.equal(w.flowDir[j],Math.sign(j-at(x,y)));a.equal(w.life[j],0);
});
test('uninterrupted Bresenham stroke, edge safe, then clear',()=>{
 const s=new SimulationEngine();s.line(0,0,479,269,0,WOOD);
 a.equal(s.world.mat.reduce((n,m)=>n+(m===WOOD),0),W);
 a.equal(s.world.mat.at(-1),WOOD);s.clear();a.equal(s.dirty.curr.count,0);a.ok(s.world.mat.every(m=>m===AIR));
});
test('demo preserves counts for 150 ticks',()=>{
 const s=new SimulationEngine();s.seed();const counts=()=>s.world.mat.reduce((all,m)=>(all[m]++,all),[0,0,0,0,0]);const before=counts();
 for(let i=0;i<150;i++)s.step();a.deepEqual(counts(),before);
});
const M=require('../.test-build/core/materials');
const count=(s,m)=>s.world.mat.reduce((n,k)=>n+(k===m),0);
const meanY=(s,m)=>{
 let total=0, n=0;for(let i=0;i<s.world.mat.length;i++)if(s.world.mat[i]===m){total+=(i/W)|0;n++;}
 return total/n;
};
function run(s,ticks,cb=()=>{}){for(let i=0;i<ticks;i++){s.step();cb();}}
test('lab 1: oil floats, surface fire spreads, liquid water loss equals net phase changes',()=>{
 const s=new SimulationEngine();s.lab(1);
 const water=count(s,WATER),oil=count(s,M.OIL);a.ok(meanY(s,WATER)<meanY(s,M.OIL));
 run(s,180);
 a.ok(meanY(s,WATER)>meanY(s,M.OIL)+15);
 a.equal(count(s,WATER),water);a.equal(count(s,M.OIL),oil);
 const fuel=s.world.mat.findIndex((m,i)=>i>W&&m===M.OIL&&s.world.mat[i-W]===AIR);
 a.ok(fuel>0);s.brush(fuel%W,((fuel/W)|0)-1,0,M.FIRE);
 let reach=0, vapor=0, condensed=0;
 run(s,280,()=>{
  for(let x=fuel%W+reach;x<W;x++) for(let y=90;y<210;y++){
   const i=y*W+x;if(s.world.mat[i]===M.OIL&&(s.world.flags[i]&M.BURNING))reach=Math.max(reach,x-fuel%W);
  }
  vapor+=s.frameEvents.vaporizeCount;condensed+=s.frameEvents.condenseCount;});
 a.ok(reach>=50,'exposed surface fire reaches at least 50 columns without igniting its submerged bulk');a.ok(count(s,M.OIL)<oil);a.equal(count(s,WATER),water-vapor+condensed);
});
test('lab 2: lava quenches, steam rises and leaves new water at cool roof',()=>{
 const s=new SimulationEngine();s.lab(2);
 let quench=0, vaporPeak=0, dropletsNearRoof=0;run(s,210,()=>{
  quench+=s.frameEvents.vaporizeCount;
  vaporPeak=Math.max(vaporPeak,count(s,M.STEAM));
  let n=0;for(let y=64;y<90;y++)for(let x=90;x<390;x++)if(s.world.mat[at(x,y)]===WATER)n++;
  dropletsNearRoof=Math.max(dropletsNearRoof,n);
 });
 a.ok(quench>100);a.ok(vaporPeak>100);a.ok(count(s,M.OBSIDIAN)>100);a.ok(dropletsNearRoof>0,'fresh condensation appeared above initial water');
});
test('lab 3: single spark crosses wire and water, ignites powder, then stops',()=>{
 const s=new SimulationEngine();s.lab(3);s.brush(100,167,2,M.SPARK);
 let pulses=0, blasts=0, sawWire=false,sawWater=false;
 run(s,300,()=>{
  pulses+=s.frameEvents.sparkCount;blasts+=s.frameEvents.explosionCount;
  sawWire||=!!(s.world.flags[at(180,167)]&M.ELECTRIC);
  for(let x=260;x<303;x++)for(let y=176;y<208;y++)if(s.world.mat[at(x,y)]===WATER&&(s.world.flags[at(x,y)]&M.ELECTRIC))sawWater=true;
 });
 a.ok(sawWire&&sawWater);a.ok(pulses>100&&blasts>0);a.equal(s.frameEvents.sparkCount,0);
 a.ok(!s.world.flags.some(f=>f&M.ELECTRIC));
});
test('lab 4: acid consumes itself and makes rising gas',()=>{
 const s=new SimulationEngine();s.lab(4);const acid=count(s,M.ACID);
 let corrosion=0,gas=0;run(s,110,()=>{corrosion+=s.frameEvents.acidDissolveCount;gas=Math.max(gas,count(s,M.ACID_GAS));});
 a.ok(corrosion>100&&gas>100);a.ok(count(s,M.ACID)<acid);a.ok(meanY(s,M.ACID_GAS)<meanY(s,M.ACID));
});
test('hot sand becomes transparent glass, metal shares heat, lava remains luminous',()=>{
 const s=new SimulationEngine(), w=s.world;
 s.brush(30,30,0,SAND);w.temp[at(30,30)]=1620;
 s.brush(50,50,0,M.METAL);s.brush(51,50,0,M.METAL);w.temp[at(50,50)]=440;
 s.brush(60,60,0,M.LAVA);run(s,1);
 const melt=w.mat.indexOf(M.MOLTEN_GLASS);a.ok(melt>=0);a.equal(count(s,M.MOLTEN_GLASS),1);
 a.ok(w.temp[at(51,50)]>20);
 const lava=w.mat.indexOf(M.LAVA);a.equal(w.temp[lava],1100);a.ok(w.lightMetaRGBA[lava]&0xffffff);
 // The surrounding air is a finite heat sink. No forced material write or temperature reset.
 run(s,64);
 const glass=w.mat.indexOf(M.GLASS);a.ok(glass>=0);a.equal(count(s,M.MOLTEN_GLASS),0);
 a.equal(w.lightMetaRGBA[glass]>>>24,28);a.ok(M.properties[M.GLASS].refractiveIndex>1);
});
test('quenching and condensation work across a chunk boundary',()=>{
 const s=new SimulationEngine();
 s.brush(15,17,0,STONE);s.brush(16,17,0,STONE);s.brush(17,17,0,STONE);
 s.brush(15,16,0,WATER);s.brush(16,16,0,M.LAVA);
 run(s,1);a.equal(s.frameEvents.vaporizeCount,1);
 a.equal(count(s,M.OBSIDIAN),1);a.equal(count(s,M.STEAM),1);
});
test('painted rock sinks through water while foundation stays fixed',()=>{
 const s=new SimulationEngine();
 for(let y=90;y<110;y++)for(let x=30;x<60;x++)s.brush(x,y,0,WATER);
 for(let x=26;x<64;x++)s.brush(x,110,0,STONE);
 s.brush(45,85,2,M.ROCK);const rock=count(s,M.ROCK),water=count(s,WATER);
 run(s,64);a.equal(count(s,M.ROCK),rock);a.equal(count(s,WATER),water);
 a.ok(meanY(s,M.ROCK)>105);
 for(let x=26;x<64;x++)a.equal(s.world.mat[at(x,110)],STONE);
});
test('fast water sweep emits separated dabs, not a thick platform',()=>{
 const s=new SimulationEngine();
 const x=35,y=56,r=10;
 s.brush(x,y,r,WATER);s.waterTrail(x,y,435,y,r,0,true);
 let filled=0,gap=false;for(let i=60;i<421;i++)if(s.world.mat[at(i,y)]===WATER)filled++;else gap=true;
 a.ok(gap&&filled<300);
 const water=count(s,WATER);
 run(s,70);
 a.equal(count(s,WATER),water);a.equal(meanY(s,WATER)>95,true);
});
const {CAPACITY}=require('../.test-build/physics/ParticlePool');
const {makeNoise,audioUnit,blastPitch}=require('../.test-build/audio/SoundEngine');
test('an anchored wall absorbs radial game effects on the far side',()=>{
 const s=new SimulationEngine(),w=s.world;
 for(let y=90;y<=130;y++)w.set(106,y,STONE);
 w.set(108,110,WOOD);w.set(93,110,SAND);
 s.explosions.triggerExplosion(101,110,17,1.35);
 a.equal(w.mat[at(106,110)],STONE);a.equal(w.mat[at(108,110)],WOOD);
 a.equal(w.flags[at(108,110)]&M.BURNING,0);a.equal(w.mat[at(93,110)],AIR);
 a.ok(s.particles.count>0);
});
test('radial hits arm neighboring powder with a one-to-three-step fuse',()=>{
 const s=new SimulationEngine();s.brush(110,120,0,M.GUNPOWDER);
 s.explosions.triggerExplosion(102,120,16,1.4);
 a.equal(s.world.mat[at(110,120)],M.GUNPOWDER);
 a.ok(s.world.burn[at(110,120)]>=1&&s.world.burn[at(110,120)]<=3);
 let when=0;run(s,3,()=>{if(s.frameEvents.explosionCount&&!when)when=s.ticks;});
 a.ok(when>=1&&when<=3);a.equal(count(s,M.GUNPOWDER),0);
});
test('fixed particle pool does not over-allocate and a lifted pixel can reenter intact',()=>{
 const s=new SimulationEngine(),p=s.particles,w=s.world;
 for(let i=0;i<CAPACITY+8;i++)p.spark(20,20,1,-1,1);
 a.equal(p.count,CAPACITY);s.step();a.equal(p.count,0);
 for(let x=0;x<120;x++)w.set(x,78,STONE);
 for(let y=27;y<81;y++)w.set(49,y,STONE);
 w.set(43,43,M.ROCK);w.temp[at(43,43)]=24;const c=w.colorRGBA[at(43,43)];
 a.ok(p.lift(at(43,43),5,-1));a.equal(count(s,M.ROCK),0);
 run(s,170);a.equal(p.count,0);a.equal(p.landed,1);a.ok(p.bounced>0);
 const i=w.mat.indexOf(M.ROCK);a.ok(i>at(0,70));a.equal(w.colorRGBA[i],c);
});
test('airborne ember lights a disconnected oil patch',()=>{
 const s=new SimulationEngine(),w=s.world;
 for(let y=50;y<110;y++)w.set(172,y+5,STONE);
 for(let y=60;y<85;y++)w.set(171,y,M.OIL);
 s.particles.spark(142,65,4.5,-.4,32);
 run(s,8);a.ok(s.particles.ignited>0);a.ok(w.flags.some(x=>x&M.BURNING));
});
test('procedural audio input bounds and generated noise',()=>{
 const noise=new Float32Array(2000);makeNoise(noise);
 a.ok(noise.every(n=>Math.abs(n)<=.821));a.ok(noise.some(n=>n>.6)&&noise.some(n=>n<-.6));
 a.equal(audioUnit(-1),0);a.equal(audioUnit(2),1);a.equal(audioUnit(NaN),0);
 a.ok(blastPitch(24)<blastPitch(10));
});
test('the stage 3 preset chains in steps, lights exposed oil, and preserves shielded oil',()=>{
 const s=new SimulationEngine();s.lab(5);s.brush(219,175,1,M.FIRE);
 let ignitionFrames=0,    exposed=false,shielded=true;
 run(s,180,()=>{
  if(s.frameEvents.explosionCount)ignitionFrames++;
  for(let y=185;y<208;y++)for(let x=127;x<370;x++){
   const i=at(x,y);if(s.world.mat[i]!==M.OIL||!(s.world.flags[i]&M.BURNING))continue;
   if(x>=326)exposed=true;
   if(x<165)shielded=false;
  }
 });
 a.ok(ignitionFrames>2);a.ok(exposed);a.ok(shielded);
 a.ok(s.particles.visiblePeak>100);a.ok(s.particles.bounced>0);
 a.ok(s.particles.landed>0);
 // Dense ash/sand can plug the final landing sites. A blocked debris packet is retained, never deleted.
 const p=s.particles;
 for(const id of p.active.slice(0,p.count)){
  a.equal(p.kind[id],1,'no expired embers remain');
  const px=p.x[id]|0, py=p.y[id]|0;
  for(let y=py-2;y<=py+2;y++)for(let x=px-2;x<=px+2;x++)s.world.set(x,y,AIR);
 }
 for(let t=0;t<12&&p.count;t++)p.step();
 a.equal(p.count,0,'all retained matter can settle as soon as space is available');
});
