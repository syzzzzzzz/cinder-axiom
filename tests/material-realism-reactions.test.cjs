const {test}=require('node:test'), assert=require('node:assert/strict');
const M=require('../.test-build/core/materials');
const {SimulationEngine}=require('../.test-build/core/SimulationEngine');
const {reactionRules}=require('../.test-build/physics/ReactionRegistry');
function scene() {
  const s=new SimulationEngine(20,20),w=s.world;
  for(let y=0;y<20;y++) for(let x=0;x<20;x++) w.set(x,y,M.GLASS);
  s.thermal.setDiffusionEnabled(false);
  return {s,w,set:(x,y,m,t)=>{w.set(x,y,m);if(t!==undefined)w.temp[y*20+x]=t;}};
}
const tally=(w,m)=>w.mat.reduce((n,v)=>n+(v===m),0);
function step(s,n=1){for(let k=0;k<n;k++){s.dirty.curr.rect(0,0,19,19);s.step();}}
test('contact registry authored data is immutable, unique and in range',()=>{
 const seen=new Set();
 for(const r of reactionRules){assert.ok(Object.isFrozen(r));assert.ok(r.chance>0 && r.chance<=255);
   assert.ok(r.minTempA<=r.maxTempA);const signature=[r.a,r.b].sort().join(':');
   assert.ok(!seen.has(signature));seen.add(signature);}
});
test('sealed hot vapor survives its obsolete effect lifetime and conserves the water inventory',()=>{
 const {s,w,set}=scene();
 set(10,10,M.STEAM,200);
 step(s,190);
 assert.equal(tally(w,M.STEAM),1);assert.equal(tally(w,M.WATER),0);
});
test('open hot oil cover lifts a real oil pixel; cold contact creates neither steam nor oil',()=>{
 for(const hot of [false,true]){
  const {s,w,set}=scene();for(let y=3;y<=7;y++)set(10,y,M.AIR);set(10,8,M.OIL,hot?1200:30);set(10,9,M.WATER,95);
  step(s);
  const parcels=()=>Array.from(s.particles.active.subarray(0,s.particles.count))
    .filter(p=>s.particles.mat[p]===M.OIL);
  assert.equal(tally(w,M.OIL)+parcels().length,1);assert.equal(tally(w,M.STEAM),Number(hot));
  assert.equal(tally(w,M.WATER),Number(!hot));
  if(hot){const first=s.particles.y[parcels()[0]];step(s);
    assert.ok(first<8.5 && s.particles.y[parcels()[0]]<first,'a real parcel travels upwards over two steps');}
 }
});
test('a sealed hot clay parcel keeps its bound water; a vent returns one parcel and spends heat',()=>{
 for(const vent of [false,true]){
  const {s,w,set}=scene();set(10,10,M.MUD,480);if(vent)set(10,9,M.AIR);
  const pre=w.temp[210], mass=w.moisture[210]/32;
  step(s);
  assert.equal(tally(w,M.STEAM)+w.moisture[210]/32,mass);
  assert.equal(tally(w,M.STEAM),Number(vent));
  if(vent)assert.ok(w.temp[210]<pre);
 }
});
test('dilution spreads into the second water layer and preserves the concentration inventory',()=>{
 const {s,w,set}=scene();set(8,10,M.ACID);set(9,10,M.WATER);set(10,10,M.WATER);
 step(s,5);
 assert.equal(w.acidStrength.reduce((a,b)=>a+b,0),255);
 assert.ok(w.acidStrength[210]>0 && w.acidStrength[208]<255);
});
test('a single light gas parcel needs oxygen to leave water vapor; starvation preserves the parcel',()=>{
 for(const oxygen of [0,1]){
  const {s,w,set}=scene();set(10,10,M.HYDROGEN);set(9,10,M.FIRE);
  let vapor=0;
  for(let t=0;t<20;t++){s.atmosphere.oxygen.fill(oxygen);step(s);vapor=Math.max(vapor,tally(w,M.STEAM));}
  assert.equal(tally(w,M.HYDROGEN),1-oxygen);assert.equal(vapor,oxygen);
 }
});
test('freezing requires sufficient nearby cold capacity instead of superheating the donor',()=>{
 for(const enough of [false,true]){
  const {s,w,set}=scene();set(10,10,M.CRYO_GEL,enough?-120:-11);set(11,10,M.WATER,enough?2:94);
  for(let t=0;t<8;t++){s.chemistry.begin(t);s.chemistry.cell(10,10);}
  assert.equal(w.mat[211],enough?M.ICE:M.WATER);
  assert.ok(w.temp[210]<= (enough?-40:-11));if(!enough)assert.equal(w.temp[211],94);
 }
});
