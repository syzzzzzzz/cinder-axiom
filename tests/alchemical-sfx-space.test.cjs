const test=require('node:test'),assert=require('node:assert/strict');
const {AcousticPath,wallDepth}=require('../.test-build/audio/AcousticPath');
const {SfxEmitter}=require('../.test-build/audio/SfxEmitter');
const {GridWorld}=require('../.test-build/core/GridWorld');
const {STONE}=require('../.test-build/core/materials');
test('spatial field counts pixel thickness, independent of traversal direction; distant returns shed less energy',()=>{
  const w=new GridWorld(48,32),p=new AcousticPath();
  p.world=w;p.x=4;p.y=16;p.width=48;
  const near={...p.sample(7,16)},open={...p.sample(43,16)};
  assert.ok(open.wet/open.dry>near.wet/near.dry);
  let prev=open;
  for(let k=1;k<=7;k++){
    w.set(10+k,16,STONE);
    assert.equal(wallDepth(w,41,16,4,16),Math.min(6,k));
    const mix={...p.sample(43,16)};
    if(k<=6){assert.ok(mix.hz<prev.hz);assert.ok(mix.dry<prev.dry);}
    else assert.equal(mix.hz,prev.hz);
    prev=mix;
  }
});
test('real emitter steals the oldest lower priority voice, never opens a seventeenth voice',()=>{
  const c={sampleRate:8000,currentTime:0};
  let stopped=0;
  const param=()=>({value:0,setTargetAtTime() {}});
  const node=()=>({context:c,connect(){},disconnect(){},pan:param(),gain:param(),frequency:param(),Q:param()});
  c.createGain=c.createStereoPanner=c.createBiquadFilter=node;
  c.createBufferSource=()=>({...node(),start(){},stop(){stopped++;},playbackRate:param()});
  c.createBuffer=(_,n)=>({getChannelData:()=>new Float32Array(n)});
  const e=new SfxEmitter(),out=node();
  for(let i=0;i<16;i++){
    c.currentTime+=.051;
    assert.ok(e.play(c,out,['coin','pixel','wand','footstep'][i%4],10,10));
  }
  assert.equal(stopped,0);
  assert.ok(e.play(c,out,'collapse',10,10));
  assert.equal(stopped,1);
  assert.equal(e.nodeCount,16*5);
  assert.equal(e.play(c,out,'spark',10,10),false);
  e.reset();
  assert.equal(e.nodeCount,0);
});
test('simultaneous material events reach their own emitter across fixed steps; inactive slots do not move',()=>{
  const {SimulationEngine}=require('../.test-build/core/SimulationEngine');
  const {MaterialAudioFrame}=require('../.test-build/audio/MaterialAudioFrame');
  const {SoundEngine}=require('../.test-build/audio/SoundEngine');
  const sim=new SimulationEngine(64,32),sampler=new MaterialAudioFrame(),frame={};
  sim.chemistry.onMaterialChange('iceMelt',5,12);
  sim.explosions.onMaterialChange('crystalShatter',55,10);
  sampler.sample(sim,frame);
  const slots=frame.materialPoints;
  sim.recordMaterialAudio('woodBreak',19,9);sampler.sample(sim,frame);
  sim.chemistry.onMaterialChange('iceMelt',7,11);sampler.sample(sim,frame);
  assert.equal(frame.materialPoints,slots);
  assert.equal(frame.iceMeltCount,2);assert.equal(frame.crystalBreakCount,1);
  assert.equal(frame.iceBreakCount,undefined);
  const heard=[],sound=new SoundEngine();
  sound.mixer={ctx:{state:'running',currentTime:0},musicBus:{},muted:false};
  sound.music.tick=()=>{};sound.flame=sound.hiss={gain:{setTargetAtTime(){}}};
  sound.playEffect=(id,x,y)=>heard.push([id,x,y]);
  sound.update({...frame,burningCount:0,vaporizeCount:0,acidDissolveCount:0});
  assert.deepEqual(heard,[['iceMelt',7,11],['crystalBreak',55,10],['woodBreak',19,9]]);
});
