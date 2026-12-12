const {test}=require('node:test'),assert=require('node:assert/strict');
const {SoundEngine}=require('../.test-build/audio/SoundEngine');
const frame={burningCount:8,vaporizeCount:6,acidDissolveCount:1,sparkCount:2,explosionCount:1,explosionRadius:28};
function rig(){
 const nodes=[],params=()=>({value:0,events:[],setValueAtTime(v,t){this.events.push(['set',v,t]);},linearRampToValueAtTime(v,t){this.events.push(['lin',v,t]);},exponentialRampToValueAtTime(v,t){this.events.push(['exp',v,t]);},setTargetAtTime(){},cancelAndHoldAtTime(){}});
 function node(type){const n={type,disconnected:false,gain:params(),frequency:params(),Q:params(),stopTime:Infinity,connect(){},disconnect(){this.disconnected=true;},start(){},stop(t){this.stopTime=t;}};nodes.push(n);return n;}
 const c={state:'running',currentTime:0,createOscillator:()=>node('osc'),createBiquadFilter:()=>node('filter'),createGain:()=>node('gain'),createBufferSource:()=>node('sample')};
 const sound=new SoundEngine();
 sound.mixer={ctx:c,sfxBus:{},musicBus:{},activeAudioNodes:6,sfxVolume:1,muted:false,triggerExplosionDuck(){}};
 sound.noise={};sound.flame=sound.loop('bandpass',570,.85);sound.hiss=sound.loop('highpass',2550,.7);
 sound.music={activeAudioNodes:14,tick(){},resetScene(){}};
 function advance(t){c.currentTime=t;for(const n of nodes)if(n.stopTime<=t&&n.onended)n.onended();}
 return {sound,c,nodes,advance};
}
test('SFX use distinct material spectra, dash sweep, dual metallic streak and a finite envelope',()=>{
 const {sound,nodes,advance}=rig();
 sound.playEffect('dash');let sweep=nodes.find(n=>n.type==='bandpass'&&n.frequency.events.length);
 assert.deepEqual(sweep.frequency.events,[['set',2450,0],['exp',330,.12]]);
 advance(1);sound.playEffect('crystalBreak');assert.deepEqual(nodes.filter(n=>n.type==='sine').map(n=>n.frequency.events[0][1]),[2200,3210,4800]);
 advance(2);sound.pickup(1);advance(2.2);sound.pickup(1);
 const coins=nodes.filter(n=>['sine','triangle'].includes(n.type)).slice(-4);assert.equal(coins.length,4);
 assert.ok(coins[1].frequency.events[0][1]>coins[0].frequency.events[0][1]);assert.ok(coins[2].frequency.events[0][1]>coins[0].frequency.events[0][1]);
 advance(3);assert.equal(sound.activeAudioNodes,26);
});
test('180 simulated seconds of collisions, material breaks, motific cues and scene resets never exceed 39 nodes',()=>{
 const {sound,nodes,advance}=rig();
 const effects=['dash','iceBreak','iceMelt','crystalBreak','woodBreak','chest'],cues=['envKill','breachKill','holy','puzzleWin','death','victory'];
 for(let i=0;i<1800;i++){
  advance(i/10);if(i%87===0)sound.resetScene();
  sound.stinger(cues[i%6]);sound.playEffect(effects[i%6]);sound.update(frame,true);sound.pickup(2);
  assert.ok(sound.activeAudioNodes<40);assert.equal(nodes.filter(n=>!n.disconnected).length+20,sound.activeAudioNodes);
 }
 sound.resetScene();advance(184);assert.equal(sound.activeAudioNodes,26);
});
