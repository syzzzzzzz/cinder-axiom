const {test}=require('node:test'),a=require('node:assert/strict');
const {MusicEngine}=require('../.test-build/audio/MusicEngine');
const {euclidean,markovStep,randomStream,SCALES,pitch,midiToHz}=require('../.test-build/audio/MusicTheory');
test('eight scales, signed degrees and even Euclidean spacing',()=>{
 a.equal(Object.keys(SCALES).length,8);a.equal(pitch('A_AEOLIAN',-7),33);a.equal(midiToHz(69),440);
 for(let p=1;p<=16;p++){let hits=euclidean(16,p,3).flatMap((x,i)=>x?[i]:[]);a.equal(hits.length,p);let d=hits.map((x,i)=>(hits[(i+1)%p]+16-x)%16);a.ok(Math.max(...d)-Math.min(...d)<=1);}
 const rng=randomStream(121);let degree=0;for(let i=0;i<1024;i++){const n=markovStep(degree,rng);a.ok(n>=-2&&n<=10&&Math.abs(n-degree)<=4);degree=n;}
});
test('score follows six biomes, threat, abyss, holy mountain and puzzle',()=>{
 const m=new MusicEngine();for(const [key,bpm] of Object.entries({MINES:122,FLOODED:122,CORROSIVE:122,FOUNDRY:122,FROZEN_VAULT:114,CRYSTAL_HALL:114})){m.setScene({mode:'ROGUELIKE',biomeId:key,depth:1});a.equal(m.snapshot().bpm,bpm);}
 m.setScene({depth:20,combat:1,hp:.12,mutators:['PERPETUAL_DARKNESS']});a.equal(m.snapshot().bpm,114);a.ok(m.snapshot().layerGains[3]>.7);a.ok(m.snapshot().cutoff<1200);
 m.setScene({rest:true});a.equal(m.snapshot().cutoff,650);a.deepEqual(m.snapshot().layerGains.slice(2),[0,0]);
 m.setScene({mode:'PUZZLE',rest:false,depth:1});a.equal(m.snapshot().bpm,84);a.deepEqual(m.snapshot().layerGains.slice(2),[0,0]);
});
const {createSpaceIR}=require('../.test-build/audio/SpaceDSP');
test('current cathedral response contains independent stereo reflections and decays',()=>{
 const sampleRate=12000;const ir=createSpaceIR({sampleRate,createBuffer(c,n){const data=Array.from({length:c},()=>new Float32Array(n));return {getChannelData:i=>data[i]};}},'CRYSTAL_HALL');
 const l=ir.getChannelData(0),r=ir.getChannelData(1);a.equal(l.length,20760);a.notDeepEqual(l.slice(220,1000),r.slice(220,1000));
 const energy=(buf)=>buf.reduce((sum,v)=>sum+v*v,0);a.ok(energy(l.slice(0,1000))>energy(l.slice(-1000))*100);
});
test('three simulated audio-clock minutes: schedule advances independent of frames, node ceiling holds, dispose disconnects graph',()=>{
 let now=0,live=0,peak=0;const ended=new Map(),ctx={sampleRate:1000,state:'running',startRendering(){},get currentTime(){return now;},createBuffer(c,n){const a=Array.from({length:c},()=>new Float32Array(n));return {getChannelData:i=>a[i]};}};
 const param=()=>({value:0,setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){},setTargetAtTime(){}});
 function node(){live++;peak=Math.max(peak,live);let released=false;return {type:'',frequency:param(),gain:param(),pan:param(),detune:param(),delayTime:param(),Q:param(),connect(){},disconnect(){if(!released){released=true;live--;}},start(){},stop(at=now){ended.set(this,at);},onended:null};}
 for(const name of ['BiquadFilter','Gain','Convolver','Delay','StereoPanner','Oscillator','BufferSource'])ctx['create'+name]=node;
 const m=new MusicEngine();m.attach(ctx,{});m.setScene({mode:'ROGUELIKE',biomeId:'CRYSTAL_HALL',depth:15,hp:.1,combat:1,mutators:['OVERCHARGED_GRID']});
 for(let i=0;i<7200;i++){now=i*.025;for(const [n,t] of ended)if(t<=now){ended.delete(n);n.onended?.();}m.scheduleUntil(now+.1);a.equal(live,m.activeAudioNodes);}
 a.ok(m.snapshot().step>1200);a.ok(m.snapshot().scheduledVoices>600);a.ok(peak<=22);m.resetScene();a.equal(live,0);
});
