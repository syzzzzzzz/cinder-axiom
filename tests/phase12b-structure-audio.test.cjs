const test=require('node:test');
const assert=require('node:assert/strict');
const {SimulationEngine}=require('../.test-build/core/SimulationEngine');
const {GameStructures}=require('../.test-build/game/GameStructures');
const {AIR,STONE,WATER}=require('../.test-build/core/materials');
const {sfxBuffer,soundGap}=require('../.test-build/audio/SfxMaterials');

function fill(w,x,y,width,height,material){
  for(let j=y;j<y+height;j++)for(let i=x;i<x+width;i++)w.set(i,j,material);
}
function workshop(wet){
  const sim=new SimulationEngine(120,104),w=sim.world;
  fill(w,0,91,120,13,STONE);
  fill(w,64,21,7,70,STONE);
  fill(w,32,18,36,6,STONE);
  fill(w,34,24,4,16,STONE);
  fill(w,30,40,13,5,STONE);
  if(wet)fill(w,15,63,43,28,WATER);
  const events=[],rig=new GameStructures(sim);
  rig.bind(true);
  rig.onSound=(kind,x,y,strength)=>events.push({kind,x,y,strength,tick:sim.ticks});
  fill(w,34,28,4,5,AIR);
  const advance=n=>{for(let i=0;i<n;i++){sim.ticks++;rig.step();}};
  return {sim,w,rig,events,advance};
}
test('12B audio: real cut emits a warning before one dry ground strike, not a sound every bounce',()=>{
  const {events,advance,rig}=workshop(false);
  advance(8);
  assert.equal(rig.bodies.count,0,'warning precedes extraction');
  assert.deepEqual(events.map(e=>e.kind),['stress']);
  advance(165);
  assert.deepEqual(events.map(e=>e.kind),['stress','collapse']);
  const [a,b]=events;
  assert.ok(b.tick>a.tick+16 && b.y>=90 && b.y<=92);
  assert.ok(b.strength>0 && b.strength<=1);
  assert.equal(rig.bodies.settled,1);
});
test('12B audio: entering a real water surface produces one splash and no underwater dry slam',()=>{
  const {events,w,advance,rig}=workshop(true);
  const before=w.mat.reduce((sum,m)=>sum+Number(m===WATER),0);
  advance(175);
  assert.deepEqual(events.map(e=>e.kind),['stress','splash']);
  const p=events[1];
  assert.ok(p.y>=63 && p.y<71 && p.strength>0 && p.strength<=1);
  assert.equal(rig.bodies.settled,1);
  assert.equal(w.mat.reduce((sum,m)=>sum+Number(m===WATER),0),before);
});
test('12B audio: cues have distinct, bounded PCM and explicit rate limits',()=>{
  const ctx={sampleRate:48000,createBuffer(ch,n){
    const data=new Float32Array(n);return {getChannelData:()=>data};
  }};
  const wave=[];
  for(const cue of ['stress','collapse','splash']){
    const a=sfxBuffer(ctx,cue,600).getChannelData(0);
    let peak=0;
    for(let i=0;i<a.length;i++){assert.ok(Number.isFinite(a[i]));peak=Math.max(peak,Math.abs(a[i]));}
    assert.ok(peak>.15 && peak<1);
    assert.ok(soundGap(cue)>=.14);
    wave.push(a);
  }
  assert.equal(new Set(wave.map(a=>a.length)).size,3);
});
