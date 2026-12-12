const test=require('node:test'),assert=require('node:assert/strict');
const {join,resolve}=require('node:path');
const close=(a,b,eps=1e-6)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<eps,'expected '+a+' ≈ '+b);
const audio=name=>require('../.test-build/audio/'+name);
const goldenBars={
  "mines": [
    "D2! - - D2 · - D2 - · Eb2! D2 - · - C2 -",
    "D2! - - D2 · - F2 - · G2 F2 - Eb2! - C2 -",
    "D2! - - D2 · - D2 - · Eb2! D2 - · - A1 -",
    "Bb1! - - Bb1 · - A1! - G1 - F1 - Eb2! - C2 D2",
    "D4! - - · Eb4 - D4 - · A3 Bb3 - A3 - G3 -",
    "F3! - - ~G3 A3 - - - · - G3 F3 Eb3! - D3 -",
    "D4! - - · Eb4 - F4! - · D4 C4 - Bb3 - A3 -",
    "Bb3! - - A3 G3 - F3 - Eb3! - F3 G3 A3! - - -"
  ],
  "frozen_crystal": [
    "F#4 A4 C#5 F#4 A4 C#5 F#4 A4 C#5 F#4 A4 C#5 F#4 E5 C#5 A4",
    "D4 A4 C#5 D4 A4 C#5 D4 A4 C#5 D4 A4 C#5 E4 B4 G#4 E4",
    "B3 F#4 A4 B3 F#4 A4 B3 F#4 A4 C#4 G#4 B4 C#4 G#4 B4 C#5",
    "C#4 G#4 B4 D5 B4 G#4 C#4 G#4 B4 F4 G#4 B4 C#5 - - -"
  ],
  "boss_crucible": [
    "E2! - - - - - F2! - E2! - - - · - G#2! -",
    "A2! - - - G#2 - F2 - E2! - - - · - D2 -",
    "E2! - - - - - F2! - G#2! - A2 - B2! - C3! -",
    "B2! - A2 - G#2 - F2 - E2! - F2 D2 E2! - - -",
    "E4! E3 F4 E3 G#4! E3 A4 E3 B4! E3 A4 E3 G#4 E3 F4 E3",
    "E4! E3 F4 G#4 A4! - G#4 F4 E4! - D4 C4 B3! - - -",
    "E4! E3 F4 E3 G#4! E3 B4! E3 C5! E3 B4 E3 A4 E3 G#4 E3",
    "F4! - E4 D4 C4! - B3 A3 G#3! F3 G#3 B3 E4! - - -"
  ],
  "sanctum": [
    "D3 - A3 - E4 - F4 - A4 - - - E4 - - -",
    "Bb2 - F3 - A3 - D4 - F4 - - - D4 - - -",
    "G2 - D3 - A3 - Bb3 - D4 - - - A3 - - -",
    "A2 - E3 - G3 - D4 - C#4 - - - A3 - - -"
  ]
};
const goldenDrums={
  "mines": [
    "9.....6...8.....",
    "....5.......5..3",
    "6242624262526243",
    "9..7..8..79...6.",
    "....9..2.3..9..2",
    "7.527.527.527...",
    "..............7.",
    "........6.......",
    "96.8..96.89..786",
    "....9.2..3.29..3",
    "8.....6.8.....7.",
    "9..7..8.......89",
    "....9...748.9...",
    "...........8.7..",
    "..............89"
  ],
  "frozen_crystal": [
    "9.....7...8.....",
    "....9..3.2..9.2.",
    "7353735373637353"
  ],
  "boss_crucible": [
    "9.....8......79.",
    "........9......2",
    "8...5...9.....6.",
    "6.4.6.4.6.4.6.54",
    "978..7978.97.897",
    "....9..2....9..2",
    "7.5.7.5.7.5.7.65",
    "2334556677889999"
  ],
  "sanctum": []
};
test('11: four authored scores match every hand-entered drum mask and melodic bass/lead measure',()=>{
  const {SCORES,parseDrums,noteMidi}=audio('ScoreLibrary');
  assert.deepEqual(Object.keys(SCORES).sort(),Object.keys(goldenBars).sort());
  for(const [id,score] of Object.entries(SCORES)){
    const actual=new Set();
    for(const bank of Object.values(score.drums)) for(const raw of Object.values(bank)){
      const str=raw.replace(/\s/g,'');
      assert.match(str,/^[.1-9]{16}$/);
      const velocity=parseDrums(raw);
      assert.equal(velocity.length,16);
      [...str].forEach((ch,i)=>close(velocity[i],ch==='.'?0:0.15+(Number(ch)-1)*0.85/8));
      actual.add(str);
    }
    for(const mask of goldenDrums[id]) assert.ok(actual.has(mask),id+': '+mask);
    const key=id==='boss_crucible'||id==='mines'?'lead':'arp';
    const rows=score.parts[key];
    assert.equal(rows.length,8,id+' needs an eight-bar A/B');
    assert.notDeepEqual(rows.slice(4),rows.slice(0,4),id+' B must not be an unchanged copy');
    const parts=Object.values(score.parts).flat().map(row=>{
      assert.equal(row.length,16,id);
      return row.map(tok=>tok===null?'·':tok).join(' ');
    });
    for(const bar of goldenBars[id]) assert.ok(parts.includes(bar),id+': '+bar);
  }
  close(noteMidi('E4!',1),65);
  close(noteMidi('~G3'),55);
});
test('11: grid has no accumulation drift over a million sixteenths; threat traverses all four intensity layers',()=>{
  const {stepTime}=audio('ScoreLibrary'),{IntensityDirector}=audio('IntensityDirector');
  for(const bpm of [84,114,122,134,144,150]){
    const start=13.875;
    for(const step of [0,1,16,16007,1000003]) close(stepTime(start,step,bpm),start+step*15/bpm,1e-8);
  }
  const director=new IntensityDirector(), levels=[];
  const settle=scene=>{
    let prior=director.value;
    for(let i=0;i<360;i++){
      director.update(1/60,scene); const v=director.value;
      assert.ok(Number.isFinite(v)&&v>=0&&v<=1&&Math.abs(v-prior)<0.15);
      levels.push(director.layer);prior=v;
    }
    return director.layer;
  };
  assert.equal(settle({enemyCount:0,combat:0}),0);
  director.impact(1);
  assert.equal(settle({enemyCount:12,nearestEnemy:16,combat:1,chaos:1,bossPhase:3}),3);
  assert.deepEqual([...new Set(levels)],[0,1,2,3]);
  assert.equal(settle({enemyCount:0,nearestEnemy:600,combat:0,chaos:0,bossPhase:0}),0);
});
test('11: combo pitch tops out over eight notes, resets after silence; pan and overlapping voices stay bounded',()=>{
  const {ComboPitch,SfxVoiceGuard,positionalPan}=audio('SfxDynamics'),c=new ComboPitch();
  assert.deepEqual(Array.from({length:10},(_,i)=>c.next(i*0.25)),[0,2,3,5,7,10,12,14,14,14]);
  assert.equal(c.next(5.751),0);
  assert.equal(c.next(6),2);
  const guard=new SfxVoiceGuard(8,4);
  assert.ok(guard.accept('coin',0,0.8));
  assert.ok(!guard.accept('coin',0.039,0.8));
  assert.ok(guard.accept('coin',0.041,0.8));
  const cap=new SfxVoiceGuard(8,4);
  for(const token of ['spark','coin']) {
    for(let i=0;i<4;i++) assert.ok(cap.accept(token,1+i*0.06,0.9));
    assert.ok(!cap.accept(token,1.26,0.9));
  }
  assert.equal(cap.active(1.27),8);
  assert.ok(!cap.accept('burst',1.27,0.9));
  assert.equal(cap.active(3),0);
  assert.ok(cap.accept('burst',3,0.1));
  close(positionalPan(50,50,400),0);
  const left=positionalPan(-10000,50,400),right=positionalPan(10000,50,400);
  assert.ok(-0.75<=left && left<0 && right>0 && right<=0.75);
  close(left,-right);
});

const validManifest={enabled:true,tracks:{
  mines:{bpm:122,bars:16,stems:{explore:'tracks/mines.opus',combat:'tracks/m2.ogg',intense:'tracks/m3.mp3'}},
  frozen_crystal:{bpm:114,bars:16,stems:{explore:'tracks/f1.opus',combat:'tracks/f2.opus',intense:'tracks/f3.opus'}},
  boss_crucible:{bpm:144,bars:16,stems:{phase1:'tracks/b1.opus',phase2:'tracks/b2.opus',phase3:'tracks/b3.opus'}},
  sanctum:{bpm:84,bars:16,stems:{explore:'tracks/sanctum.opus'}},
}};
test('11: absent/disabled external manifest does not decode or request tracks; broken groups remain wholly synthetic',async()=>{
  const {parseExternalManifest,ExternalTrackLoader}=audio('ExternalTrackLoader');
  assert.equal(parseExternalManifest(null).enabled,false);
  assert.equal(parseExternalManifest({enabled:false,tracks:validManifest.tracks}).enabled,false);
  const parsed=parseExternalManifest(validManifest);
  assert.equal(parsed.enabled,true);
  for(const id of Object.keys(validManifest.tracks)){
    assert.deepEqual({...parsed.tracks[id].stems},validManifest.tracks[id].stems);
  }
  const ctx={decodeAudioData:async()=>({length:1000,numberOfChannels:2,sampleRate:48000,duration:16*240/122})};
  for(const manifest of [async()=>{throw Error('missing');},async()=>({enabled:false})]){
    let reads=0;
    const loader=new ExternalTrackLoader({manifest,audio:async()=>{reads++;return new ArrayBuffer(8);}});
    assert.equal(await loader.prepare(ctx,'mines'),false);assert.equal(reads,0);
  }
  for(const pass of [false,true]){
    let reads=0,decodes=0;
    const loader=new ExternalTrackLoader({manifest:async()=>validManifest,audio:async path=>{
      reads++;return !pass&&path.includes('m2.ogg')?null:new ArrayBuffer(16);
    }});
    const decoder={decodeAudioData:async(bytes)=>{decodes++;return ctx.decodeAudioData(bytes);}};
    assert.equal(await loader.prepare(decoder,'mines'),pass);
    if(pass){assert.equal(reads,3);assert.equal(decodes,3);}
  }
});

test('11: native OfflineAudioContext renders actual sidechain and impact gain curves and both underwater transitions',async t=>{
  const {chromium}=require('playwright-core');
  const path=require('../scripts/audio-browser.cjs').audioBrowser(chromium);
  if(!path){t.skip('Chromium absent; native offline Web Audio not measured');return;}
  const browser=await chromium.launch({executablePath:path,args:['--no-sandbox','--disable-dev-shm-usage']});
  t.after(()=>browser.close());
  const page=await browser.newPage();
  const prelude=await require('esbuild').build({stdin:{
    contents:"export {AudioMixer} from './src/audio/AudioMixer';export {createSpaceIR} from './src/audio/SpaceDSP';",
    resolveDir:resolve(__dirname,'..')},platform:'browser',bundle:true,write:false,format:'iife',globalName:'TestAudio'});
  await page.addScriptTag({content:prelude.outputFiles[0].text});
  const data=await page.evaluate(async()=>{
    const sr=48000,c=new OfflineAudioContext(2,sr, sr),m=new TestAudio.AudioMixer();
    let limiter;
    const makeCompressor=c.createDynamicsCompressor.bind(c);
    c.createDynamicsCompressor=()=>limiter=makeCompressor();
    m.attach(c);
    const dynamics=[limiter.threshold.value,limiter.knee.value,limiter.ratio.value,limiter.attack.value,limiter.release.value];
    // Tap two isolated control paths using DC to measure the actual native sample buffers, not scheduled intentions.
    limiter.disconnect();
    const merger=c.createChannelMerger(2),constant=c.createConstantSource();
    m.bassBus.disconnect(); m.duckGain.disconnect();
    constant.connect(m.bassBus);constant.connect(m.duckGain);
    const monitor=c.createGain(); monitor.gain.value=0.000001;
    constant.connect(m.musicFilter);m.musicFilter.connect(monitor);monitor.connect(c.destination);
    m.bassBus.connect(merger,0,0);m.duckGain.connect(merger,0,1);merger.connect(c.destination);constant.start(0);
    m.setUnderwater(true);m.triggerKickSidechain(0.01);m.triggerImpactDuck(1,0.01);
    const tunnel=TestAudio.createSpaceIR(c,'TIGHT_TUNNEL'),hall=TestAudio.createSpaceIR(c,'CATHEDRAL_HALL');
    let liquid=[],dry=[];
    const wetSample=c.suspend(.22).then(()=> {
      liquid=[m.musicFilter.frequency.value,m.musicFilter.Q.value];
      m.setUnderwater(false);return c.resume();
    });
    const drySample=c.suspend(.44).then(()=> {dry=[m.musicFilter.frequency.value];return c.resume();});
    const result=await c.startRendering(); await Promise.all([wetSample,drySample]);
    const bass=result.getChannelData(0),bgm=result.getChannelData(1),at=(a,t)=>a[Math.floor(t*sr)];
    return {dynamics,liquid,dry,ir:[tunnel.duration,hall.duration],bothFinite:bass.every(Number.isFinite)&&bgm.every(Number.isFinite),
      kick:[at(bass,0.002),at(bass,.025),at(bass,.08),at(bass,.14)],
      impact:[at(bgm,.002),at(bgm,.016),at(bgm,.185),at(bgm,.39),at(bgm,.56)]};
  });
  console.log('11 native offline audio samples:',JSON.stringify(data));
  data.dynamics.forEach((v,i)=>close(v,[-3,6,12,.003,.12][i],.00001));
  close(data.ir[0],.55,.00003);close(data.ir[1],1.65,.00003);assert.ok(data.bothFinite);
  close(data.liquid[0],420,4);close(data.liquid[1],1.4,.01);close(data.dry[0],18000,15);
  close(data.kick[0],1);close(data.kick[1],10**(-5/20),.005);close(data.kick[3],1,.005);
  assert.ok(data.kick[2]>data.kick[1]&&data.kick[2]<1);
  close(data.impact[0],1);close(data.impact[1],10**(-7/20),.005);close(data.impact[2],data.impact[1],.005);
  assert.ok(data.impact[3]>data.impact[1]&&data.impact[3]<1);close(data.impact[4],1,.005);
});

test('11: native quantized boss score performs a full-bar riser, then a 150 BPM semitone lift with rendered PCM',async t=>{
  const {chromium}=require('playwright-core');
  const path=require('../scripts/audio-browser.cjs').audioBrowser(chromium);
  if(!path){t.skip('Chromium absent; native boss score not rendered');return;}
  const browser=await chromium.launch({executablePath:path,args:['--no-sandbox','--disable-dev-shm-usage']});
  t.after(()=>browser.close());
  const page=await browser.newPage();
  const bundle=await require('esbuild').build({stdin:{contents:[
    "export {MusicEngine} from './src/audio/MusicEngine';","export {SynthInstruments} from './src/audio/SynthInstruments';",
    "export {ExternalTrackLoader} from './src/audio/ExternalTrackLoader';",
  ].join('\n'),resolveDir:resolve(__dirname,'..')},platform:'browser',bundle:true,write:false,format:'iife',globalName:'Score'});
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  const result=await page.evaluate(async()=>{
    const sr=24000, c=new OfflineAudioContext(2,7*sr,sr), engine=new Score.MusicEngine();
    const risers=[],crashes=[],snares=[];
    // Observe the actual scheduled sound while preserving the original production instruments.
    const p=Score.SynthInstruments.prototype, rise=p.riser, crash=p.crash;
    const drum=p.drum;
    p.drum=function(id,t,v){if(id==='Snare')snares.push(t);return drum.call(this,id,t,v);};
    p.riser=function(t,d){risers.push([t,d]);return rise.call(this,t,d);};
    p.crash=function(t,v){crashes.push(t);return crash.call(this,t,v);};
    engine.external=new Score.ExternalTrackLoader({manifest:async()=>({enabled:false}),audio:async()=>null});
    engine.setScene({trackId:'boss_crucible',bossPhase:2,intensity:1});
    engine.attach(c,c.destination);
    const snapshots=[],sync=t=>{engine.scheduleUntil(t+.120);const s=engine.snapshot();
      snapshots.push({t,step:s.step,phase:s.bossPhase,bpm:s.bpm,transpose:s.transposeSemitones,riser:s.transition});};
    sync(0);
    const waits=[];
    for(let i=1;i<172;i++) waits.push(c.suspend(i*.04).then(()=>{
      if(i===10)engine.setScene({trackId:'boss_crucible',bossPhase:3,intensity:1});
      sync(c.currentTime);return c.resume();
    }));
    const pcm=await c.startRendering();await Promise.all(waits);
    const data=pcm.getChannelData(0);
    let ss=0;
    for(let i=0;i<data.length;i++)ss+=data[i]*data[i];
    engine.resetScene();
    return {risers,crashes,snares,snapshots,rms:Math.sqrt(ss/data.length),finite:data.every(Number.isFinite)};
  });
  assert.equal(result.risers.length,1);
  const bar=240/144;
  close(result.risers[0][0],.025+bar,.0002);
  close(result.risers[0][1],bar-.1,.0002);
  assert.ok(result.snapshots.some(s=>s.step>4 && s.step<=16 && s.phase===2 && !s.riser && s.transpose===0));
  assert.ok(result.snapshots.some(s=>s.step===17 && s.phase===2 && s.bpm===144 && s.riser==='riser'));
  assert.ok(result.snapshots.some(s=>s.step===32 && s.phase===2 && s.riser==='riser'));
  assert.ok(result.snapshots.some(s=>s.step===33 && s.phase===3 && s.bpm===150 && s.transpose===1 && !s.riser));
  assert.ok(result.crashes.some(t=>Math.abs(t-(.025+2*bar))<.0002));
  const fillStart=.025+2*bar+240/150+12*15/150;
  const hits=result.snares.filter(t=>t>=fillStart-.004&&t<fillStart+4*15/150-.004);
  assert.equal(hits.length,1,'one authored fill snare, not two stacked with the phase-2 mask');
  close(hits[0],fillStart,.004);
  assert.ok(result.finite && result.rms>0.001);
  console.log('11 native boss score:',JSON.stringify({riser:result.risers[0],crashes:result.crashes,rms:result.rms}));
});

test('11: native external stem decoder starts OPUS, OGG and MP3 together on one bar, producing real mixed PCM',async t=>{
  const {chromium}=require('playwright-core'),{spawnSync}=require('node:child_process');
  const path=require('../scripts/audio-browser.cjs').audioBrowser(chromium);
  if(!path||spawnSync('ffmpeg',['-version']).status!==0){t.skip('native Chromium/ffmpeg unavailable');return;}
  const files={};
  for(const [idx,extension,codec,format] of [[1,'opus','libopus','opus'],[2,'ogg','libvorbis','ogg'],
    [3,'mp3','libmp3lame','mp3']]){
    const r=spawnSync('ffmpeg',['-hide_banner','-loglevel','error','-f','lavfi','-i',
      'sine=frequency='+(idx*220)+':duration=2:sample_rate=48000','-c:a',codec,'-f',format,'pipe:1']);
    assert.equal(r.status,0,r.stderr?.toString());files['tracks/'+idx+'.'+extension]=r.stdout.toString('base64');
  }
  const browser=await chromium.launch({executablePath:path,args:['--no-sandbox','--disable-dev-shm-usage']});
  t.after(()=>browser.close());
  const page=await browser.newPage();
  const js=await require('esbuild').build({entryPoints:[join(__dirname,'../src/audio/ExternalTrackLoader.ts')],
    bundle:true,write:false,format:'iife',globalName:'External'});
  await page.addScriptTag({content:js.outputFiles[0].text});
  const result=await page.evaluate(async files=>{
    const c=new OfflineAudioContext(1,48000,48000),starts=[];
    const create=c.createBufferSource.bind(c);
    c.createBufferSource=()=>{const node=create(),start=node.start.bind(node);
      node.start=(...args)=>{starts.push(args);return start(...args);};return node;};
    const loader=new External.ExternalTrackLoader({
      manifest:async()=>({enabled:true,tracks:{mines:{bpm:120,bars:1,
        stems:{explore:'tracks/1.opus',combat:'tracks/2.ogg',intense:'tracks/3.mp3'}}}}),
      audio:async file=>Uint8Array.from(atob(files[file]),c=>c.charCodeAt(0)).buffer,
    });
    const ready=await loader.prepare(c,'mines');
    const synced=loader.sync(c,c.destination,'mines',.125,0,120,[1,.6,.3]);
    const buffer=await c.startRendering(),data=buffer.getChannelData(0);
    let pre=0,after=0;for(let i=0;i<data.length;i++){
      if(i<5900)pre=Math.max(pre,Math.abs(data[i]));if(i>12000)after+=data[i]**2;
    }
    loader.reset();
    return {ready,synced,starts,pre,rms:Math.sqrt(after/(data.length-12001))};
  },files);
  assert.ok(result.ready&&result.synced,'all three encodings decoded in the native context');
  assert.equal(result.starts.length,3);
  for(const args of result.starts){close(args[0],.125);close(args[1]??0,0);}
  close(result.pre,0);assert.ok(result.rms>.001);
  console.log('11 native external stem starts/RMS:',JSON.stringify(result));
});

test('music breath silences BGM at the real master but leaves a concurrent world SFX audible',async t=>{
  const {chromium}=require('playwright-core'),exe=require('../scripts/audio-browser.cjs').audioBrowser(chromium);
  if(!exe){t.skip('native Chromium audio unavailable');return;}
  const browser=await chromium.launch({executablePath:exe,args:['--no-sandbox']});t.after(()=>browser.close());
  const page=await browser.newPage();
  const bundle=await require('esbuild').build({entryPoints:[join(__dirname,'../src/audio/AudioMixer.ts')],
    bundle:true,write:false,format:'iife',globalName:'MusicBusTest'});
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  const pair=await page.evaluate(async()=>{
    const values=[];
    for(const withSfx of [false,true]){
      const c=new OfflineAudioContext(2,24000,24000),m=new MusicBusTest.AudioMixer();
      m.attach(c);m.setSpace('CATHEDRAL_HALL');
      const osc=c.createOscillator(),gain=c.createGain();gain.gain.value=.25;osc.connect(gain);
      gain.connect(m.musicBus);gain.connect(m.glassWetBus);osc.start(.01);
      m.scheduleMusicBreath(.5,.604);
      if(withSfx){
        const src=c.createOscillator(),g=c.createGain();src.frequency.value=1750;g.gain.value=.25;
        src.connect(g);g.connect(m.sfxBus);src.start(.5);src.stop(.604);
      }
      const b=(await c.startRendering()).getChannelData(0);
      function rms(begin,end){
        let sum=0;
        for(let i=begin;i<end;i++)sum+=b[i]**2;
        return Math.sqrt(sum/(end-begin));
      }
      values.push([rms(9000,10800),rms(12960,13920),rms(15400,16100)]);
    }
    return values;
  });
  assert.ok(pair[0][0]>.01 && pair[0][2]>.01,'dry/wet BGM sounds both sides of the break');
  assert.ok(pair[0][1]<10**(-70/20),'central 40 ms of music return is quiet');
  assert.ok(pair[1][1]>.02,'live SFX is not gated with music');
});
