const test=require('node:test');
const assert=require('node:assert/strict');
const M=require('../.test-build/core/materials');
const {GridWorld}=require('../.test-build/core/GridWorld');
const {GrammarCanvas}=require('../.test-build/gameplay/GrammarCanvas');
const {materializeNaturalFluids,naturalBasinReadings,tickNaturalFluidSites}=
  require('../.test-build/gameplay/NaturalFluids');
const {carveKarstLip}=require('../.test-build/gameplay/KarstSpillway');

function prepare(glyph,biome,surge=false){
  const w=new GridWorld(320,256),g=new GrammarCanvas('spring');
  g.rect(5,7,7,3,glyph);
  for(let y=112;y<176;y++)for(let x=66;x<80;x++)w.set(x,y,M.STONE);
  for(let x=80;x<192;x++)w.set(x,160,M.STONE);
  if(biome==='FLOODED')for(let x=84;x<188;x++)w.set(x,80,M.STONE);
  const pools=materializeNaturalFluids(w,g,biome,surge,[],'limestone-22');
  return {w,p:pools[0],reading:naturalBasinReadings(w)[0]};
}
const count=(w,m)=>w.mat.reduce((a,v)=>a+(v===m),0);
test('9D pre-settle conserves charged droplets and forms supported natural shallows; spillway is real water',()=>{
  const {w,reading:r}=prepare('~','FLOODED');
  assert.equal(r.ticks,32);
  assert.equal(r.groundedColumns,r.wetColumns);
  assert.ok(r.shorelineLevels>=9&&r.floorRelief>=12&&r.fillFraction<.85);
  assert.ok(r.moves>200&&r.spillwayMoves>0&&r.spillwayCharge>0);
  assert.equal(r.injected,r.retained);
  assert.equal(count(w,M.WATER),r.injected+r.spillwayCharge);
  // Compute the undulating bottom from the FINAL physical pixels; no reading from the generator.
  const heights=new Set();
  for(let x=80;x<192;x++){
    for(let y=159;y>=112;y--)if(w.mat[y*w.width+x]===M.WATER){
      heights.add(y);break;
    }
  }
  assert.ok(heights.size>=9);
  // Periodic roof seepage adds real water to the world after initial mass accounting.
  const waterBefore=count(w,M.WATER);
  for(let t=1;t<=200;t++)tickNaturalFluidSites(w,t,(x,y,m)=>w.set(x,y,m));
  assert.ok(count(w,M.WATER)>waterBefore);
});
test('9D spillway respects an impervious metal wall and crude surge does not inject water',()=>{
  const w=new GridWorld(192,160);
  for(let y=64;y<112;y++)for(let x=32;x<160;x++)w.set(x,y,x>60&&x<127?M.WATER:M.METAL);
  assert.equal(carveKarstLip(w,56,136,70),undefined);
  assert.equal(count(w,M.METAL),62*48);
  const a=prepare('~','FLOODED',true);
  assert.ok(count(a.w,M.OIL)>100);
  assert.equal(count(a.w,M.WATER),0);
});
test('9D acid fizz transfers real material and stops after draining; lava banks contain cooling crust',()=>{
  const a=prepare('a','CORROSIVE'),w=a.w,old=count(w,M.ACID);
  for(let t=1;t<=220;t++)tickNaturalFluidSites(w,t,(x,y,m)=>w.set(x,y,m));
  assert.ok(count(w,M.ACID_GAS)>0);
  assert.equal(count(w,M.ACID)+count(w,M.ACID_GAS),old);
  for(let i=0;i<w.size;i++)if(w.mat[i]===M.ACID)w.set(i%w.width,Math.floor(i/w.width),M.AIR);
  const gas=count(w,M.ACID_GAS);
  for(let t=221;t<=900;t++)tickNaturalFluidSites(w,t,(x,y,m)=>w.set(x,y,m));
  assert.equal(count(w,M.ACID_GAS),gas);
  const {w:forge}=prepare('l','FOUNDRY');
  assert.ok(count(forge,M.OBSIDIAN)>100 && count(forge,M.LAVA)>100);
});
