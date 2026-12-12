const test=require('node:test'),assert=require('node:assert/strict');
const {AudioMixer}=require('../.test-build/audio/AudioMixer');
const storage=new Map();
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
 getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)}});
function param(v=1){return {value:v,events:[],...Object.fromEntries(['cancelAndHoldAtTime','setTargetAtTime','cancelScheduledValues','setValueAtTime','linearRampToValueAtTime','exponentialRampToValueAtTime'].map(name=>[name,function(...args){this.events.push([name,...args]);}]))};}
let count=0;
class FakeContext{
 constructor(){count++;this.nodes=[];this.currentTime=5;this.sampleRate=48000;this.state='suspended';this.destination={};}
 node(props){const n={...props,outputs:[],connect(next){this.out=next;this.outputs.push(next);return next;}};this.nodes.push(n);return n;}
 createConvolver(){return this.node({buffer:null});}
 createWaveShaper(){return this.node({curve:null});}
 createOscillator(){return this.node({frequency:param(0),start(){}});}
 createBuffer(ch,n){const a=Array.from({length:ch},()=>new Float32Array(n));return {getChannelData:i=>a[i]};}
 createGain(){return this.node({gain:param()});}
 createBiquadFilter(){return this.node({frequency:param(),Q:param()});}
 createDynamicsCompressor(){return this.node(Object.fromEntries(['ratio','threshold','knee','release','attack'].map(k=>[k,param()])));}
 async resume(){await Promise.resolve();this.state='running';}
}
globalThis.AudioContext=FakeContext;
test('unlock shares one full mastering graph with parallel clean sub and independent effects',async()=>{
 storage.clear();const m=new AudioMixer(),n=count;
 assert.equal(m.ctx,null);await Promise.all([m.unlock(),m.unlock()]);
 assert.equal(count,n+1);assert.equal(m.activeAudioNodes,m.ctx.nodes.length);
 assert.equal(m.musicBus.out,m.duckGain);assert.equal(m.duckGain.out,m.musicFilter);
 assert.equal(m.bassBus.out,m.musicBus);assert.notEqual(m.subBus.out,m.bassBus.out);
 const subFilter=m.subBus.out.out.out;
 assert.deepEqual(subFilter.outputs,[m.musicOutput]);
 assert.deepEqual(m.musicOutput.outputs,[m.masterBus]);
 assert.deepEqual(m.sfxBus.out.outputs,[m.masterBus]);
 assert.deepEqual(m.sfxWetBus.out.outputs,[m.space.input]);
 assert.equal(m.musicFilter.frequency.value,18000);
 const lim=m.masterBus.out;
 assert.deepEqual([lim.threshold.value,lim.knee.value,lim.ratio.value,lim.attack.value,lim.release.value],
   [-3,6,12,.003,.12]);
 assert.equal(lim.out.out,m.ctx.destination);
 assert.ok(Math.max(...lim.out.curve)<=.96);
 const warm=m.musicFilter.out.outputs.find(n=>n.curve);
 assert.ok(warm.curve.length>=1024);assert.equal(warm.out,m.musicOutput);
});
test('independent gains restore across sessions; mute does not overwrite stored levels',async()=>{
 storage.clear();const m=new AudioMixer();assert.deepEqual([m.bgmVolume,m.sfxVolume,m.muted],[.45,.75,false]);
 let changes=0;const off=m.subscribe(()=>changes++);m.setBgmVolume(.21);m.setSfxVolume(.62);m.setMuted(true);off();m.setMasterVolume(.8);assert.equal(changes,3);
 const reload=new AudioMixer();await reload.unlock();assert.deepEqual([reload.musicBus.gain.value,reload.sfxBus.gain.value,reload.masterBus.gain.value],[.21,.62,0]);
 reload.setMuted(false);assert.equal(reload.masterBus.gain.events.at(-1)[1],.8);
 reload.setMusicCutoff(600);reload.setMusicCutoff(600);assert.equal(reload.musicFilter.frequency.events.length,1);
});
test('explosions smoothly retrigger the impact envelope without attenuating effects',async()=>{
 const m=new AudioMixer();await m.unlock();const gain=m.duckGain.gain, bottom=10**(-7/20);
 m.triggerExplosionDuck(1);
 assert.deepEqual(gain.events,[['cancelAndHoldAtTime',5],['setValueAtTime',1,5],
   ['linearRampToValueAtTime',bottom,5.003],
   ['setValueAtTime',bottom,5.183],['exponentialRampToValueAtTime',1,5.533]]);
 m.ctx.currentTime+=.01;m.triggerExplosionDuck(.6);
 assert.deepEqual(gain.events.at(-4),['cancelAndHoldAtTime',5.01]);
 assert.equal(gain.events.at(-2)[1],10**(-7*.6/20));
 assert.deepEqual(m.sfxBus.gain.events,[]);assert.equal(m.activeAudioNodes,m.ctx.nodes.length);
});

test('a weaker structural warning or splash cannot release an existing heavy impact duck early',async()=>{
 const m=new AudioMixer();await m.unlock();
 m.triggerImpactDuck(.9);
 const gain=m.duckGain.gain, prior=gain.events.slice();
 m.ctx.currentTime+=.08;
 m.triggerImpactDuck(.16,undefined,true);
 assert.deepEqual(gain.events,prior);
 m.triggerImpactDuck(1,undefined,true);
 assert.ok(gain.events.length>prior.length);
 m.ctx.currentTime+=.55;
 m.triggerImpactDuck(.16,undefined,true);
 assert.equal(gain.events.at(-2)[1],10**(-7*.16/20));
 assert.deepEqual(m.sfxBus.gain.events,[]);
});
