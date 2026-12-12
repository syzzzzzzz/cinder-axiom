const test=require('node:test'),a=require('node:assert/strict'),M=require('../.test-build/core/materials');
const {SimulationEngine}=require('../.test-build/core/SimulationEngine');
test('ICE and CRYSTAL keep original SoA indexing at large x; exact optical data and cold start',()=>{
 const s=new SimulationEngine(700,64),w=s.world;
 w.set(650,18,M.ICE);w.set(651,18,M.CRYSTAL);
 // Pillars can span hundreds of emitters; keep terrain passive or dim without changing extinction.
 a.equal(w.lightMetaRGBA[18*700+650] & 0xffffff,0);
 a.equal(w.lightMetaRGBA[18*700+651] & 0xffffff,0x0c0704);
 a.equal(w.temp[18*700+650],-20);a.equal(w.lightMetaRGBA[18*700+650]>>>24,75);a.equal(w.lightMetaRGBA[18*700+651]>>>24,28);a.equal(M.phase[M.CRYSTAL],M.SOLID);
});
test('laser heat/contact melts a real ice plug and cools adjacent cells; acid does not dissolve crystal',()=>{
 const s=new SimulationEngine(80,50),w=s.world,c=s.chemistry,i=30*80+20;
 w.set(20,30,M.ICE);w.set(21,30,M.STONE);w.temp[i]=6;w.temp[i+1]=70;c.cell(20,30);a.equal(w.mat[i],M.WATER);a.equal(w.temp[i],1);a.ok(w.temp[i+1]<70);
 for(const m of [M.FIRE,M.LAVA]){w.set(20,30,M.ICE);w.set(21,30,m);c.cell(20,30);a.equal(w.mat[i],M.WATER);}
 w.set(20,30,M.CRYSTAL);w.set(21,30,M.ACID);for(let t=0;t<255;t++){c.begin(t);c.cell(20,30);}a.equal(w.mat[i],M.CRYSTAL);
});
test('impacts fracture connected clusters only; crystal shards sweep flight paths and debris keeps its identity',()=>{
 const s=new SimulationEngine(72,44),w=s.world;
 for(let x=20;x<28;x++)for(let y=15;y<21;y++)w.set(x,y,M.CRYSTAL);
 w.set(30,16,M.ICE);a.ok(s.explosions.shatter(23,18,9)>=40);a.equal(w.mat[16*72+30],M.ICE);let contacts=0;s.particles.onShardContact=(x,y,v,m)=>{a.ok(v>=1.5);a.equal(m,M.CRYSTAL);contacts++};s.particles.step();a.ok(contacts>0);
 s.explosions.radiusScale=1.25;s.explosions.triggerExplosion(30,16,12,1.3);a.equal(s.explosions.waveRadius,15);a.ok(s.particles.mat.includes(M.ICE));
});
