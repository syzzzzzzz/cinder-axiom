// Capture every public cue through the production Web Audio graph. MP3 excerpts are not release assets.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import browserTools from './audio-browser.cjs';
import { ffmpeg, db, measure } from './audio-pcm-meter.mjs';

const out = resolve(process.argv[2] ?? 'artifacts');
const rate = 44100;
const audition = process.argv.includes('--audition');
const plaquePath = process.argv.find(a=>a.startsWith('--plaque='))?.slice(9);
const plaque = plaquePath ? JSON.parse(await readFile(plaquePath,'utf8')) : null;
if (plaque) {
  assert.ok(plaque.passed && plaque.passBy.readableFrames > 0 && plaque.passBy.plaqueCueFrames === 0);
  assert.equal(plaque.activeRead.cueId,'lore_plaque');
  assert.deepEqual(plaque.passBy.archive,[]);
  assert.ok(!plaque.passBy.cues.includes('lore_plaque'));
  assert.ok(plaque.activeRead.archive.includes(plaque.plaque.biome));
  assert.ok(plaque.activeRead.keys.some(k=>k.trusted&&k.code==='KeyE'));
  assert.deepEqual(plaque.errors,[]);
}
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
function stats(bytes) {
  let sum=0,peak=0,clipped=0;
  for(let i=0;i<bytes.length;i+=4){
    const value=Math.abs(bytes.readFloatLE(i));
    if(!Number.isFinite(value))throw Error('Invalid PCM');
    sum+=value*value;
    peak=Math.max(peak,value);
    if(value>=.999)clipped++;
  }
  const rms=Math.sqrt(sum/(bytes.length/4));
  return {pcmRmsDbFS:db(rms),peakDbFS:db(peak),clippedSamples:clipped,
    ...measure(bytes,rate),excerptSha256:digest(bytes)};
}
const server = await createServer({ logLevel: 'error', server: { host: '127.0.0.1', port: 0, hmr: false } });
let browser;
try {
  await mkdir(out, { recursive: true });
  await server.listen();
  const executablePath = browserTools.audioBrowser(chromium);
  if (!executablePath) throw Error('Native Chrome/Edge missing. Set CHROMIUM_PATH.');
  browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  const url = 'http://127.0.0.1:' + server.httpServer.address().port + '/album-audio-fixture';
  await page.route(url, route => route.fulfill({contentType:'text/html',body:'<title>Audio fixture</title>'}));
  await page.goto(url);
  // An isolated impulse is deliberately not mixed into the OST metrics. Compare a normal
  // stereo destination to the audit graph, and sample the far end of every IR, not just wet gain.
  const impulseTests=await page.evaluate(async rate=>{
    const { AudioMixer }=await import('/src/audio/AudioMixer.ts');
    const { SPACE_PRESETS }=await import('/src/audio/SpaceDSP.ts');
    const rows=[];
    for(const [space,preset] of Object.entries(SPACE_PRESETS)){
      const onset=.14,length=Math.ceil((onset+preset.seconds+.25)*rate);
      async function capture(audit){
        const c=new OfflineAudioContext(audit?8:2,length,rate);
        const mixer=new AudioMixer();
        mixer.attach(c,audit);
        mixer.setSpace(space);
        const src=c.createBufferSource();
        src.buffer=c.createBuffer(1,1,rate);
        src.buffer.getChannelData(0)[0]=.7;
        src.connect(mixer.glassWetBus);
        src.connect(mixer.sfxWetBus);
        src.start(onset);
        return c.startRendering();
      }
      const direct=await capture(false),audit=await capture(true);
      let delta=0;
      for(let ch=0;ch<2;ch++){
        const a=direct.getChannelData(ch),b=audit.getChannelData(ch);
        for(let i=0;i<length;i++)delta=Math.max(delta,Math.abs(a[i]-b[i]));
      }
      function peak(ch,start,end){
        const lane=audit.getChannelData(ch);
        let value=0;
        for(let i=Math.ceil(start*rate);i<end*rate;i++)value=Math.max(value,Math.abs(lane[i]));
        return value;
      }
      const end=onset+preset.seconds;
      rows.push({space,seconds:preset.seconds,wet:preset.wet,stereoError:delta,
        lateMusicPeak:peak(6,end-.04,end),lateWorldPeak:peak(4,end-.04,end),
        afterPeak:Math.max(peak(6,end+.15,end+.2),peak(4,end+.15,end+.2))});
    }
    return rows;
  },rate);
  for(const r of impulseTests){
    assert.ok(r.stereoError<1e-6&&r.lateMusicPeak>1e-9&&r.lateWorldPeak>1e-9&&r.afterPeak<1e-7,JSON.stringify(r));
  }
  const library = await page.evaluate(async () => (await import('/src/audio/ScoreRegistry.ts')).MUSIC_LIBRARY);
  assert.equal(library.length, 24);
  assert.equal(new Set(library.map(c => c.id)).size, 24);
  assert.equal(new Set(library.map(c => c.title)).size, 24);
  const rows = [], chunks = [];
  let offset = 0;
  for (const cue of [...library, {...library.find(c=>c.id==='boss_crucible'), stress:true}]) {
    const data = await page.evaluate(async ({ cue, rate }) => {
      const { MusicEngine } = await import('/src/audio/MusicEngine.ts');
      const { AudioMixer } = await import('/src/audio/AudioMixer.ts');
      const boss = cue.id === 'boss_crucible';
      const { SPACE_PRESETS } = await import('/src/audio/SpaceDSP.ts');
      const { SfxEmitter }=await import('/src/audio/SfxEmitter.ts');
      const { createAudioEnvironment }=await import('/src/game/AudioEnvironment.ts');
      const menu=['MENU','LAB','PUZZLE'].includes(cue.zone);
      // Story cues inherit the host's current room, not a synthetic LORE/VOID IR.
      const biomeId=Object.hasOwn(SPACE_PRESETS,cue.zone)?cue.zone:'MINES';
      const room={run:{biomeId},boss:cue.zone==='BOSS'?{x:0,y:0}:null};
      const voiceSeconds=boss?9.6:8.0, releaseSeconds=3.5, tailSeconds=1.91;
      const settle=.128, stop=settle+voiceSeconds, seconds=stop+releaseSeconds+tailSeconds;
      const ctx = new OfflineAudioContext(8, Math.ceil(seconds*rate), rate);
      const m = new AudioMixer(), engine = new MusicEngine();
      if(cue.stress){ m.bgmVolume=1;m.sfxVolume=1; }
      m.attach(ctx,true);
      const worldFx=new SfxEmitter();
      worldFx.listener(40,40,128);
      const player={x:0,y:0,width:6,height:12,hp:100};
      const scene=createAudioEnvironment({isDungeon:()=>!menu,isWizard:()=>false,wizard:{player},
        dungeon:room,viewport:{x:0,y:0},sim:{airflow:{}}},{mixer:m,setValve(){},setWind(){}});
      scene.scene(cue.zone==='SANCTUM',false,false);
      const space=m.space.current;
      const ir=SPACE_PRESETS[space];
      if(!ir || space!==m.musicSpace.current)throw Error('World/music space mismatch');
      const settled=ctx.suspend(settle);
      const rendering=ctx.startRendering();
      await settled;
      const startTime=ctx.currentTime;
      let gate;
      const intensity = cue.zone === 'SANCTUM' || cue.id === 'sanctum' ? .12 : .68;
      engine.setScene({ mode: 'ROGUELIKE', cueId: cue.id, intensity, bossPhase: boss ? 2 : 0 });
      engine.attach(ctx, m.musicBus, n => engine.activeAudioNodes + n <= 96, {
        bassBus: m.bassBus, padBus: m.bassBus ?? m.musicBus, subBus: m.subBus,
        glassWetBus: m.glassWetBus, snareWetBus: m.snareWetBus,
        triggerKick: t => m.triggerKickSidechain(t),
        setMusicCutoff: t => m.setMusicCutoff(t),
        scheduleMusicBreath: (start,end) => {
          if(gate)throw Error('Duplicate P3 breath');
          gate={start,end};m.scheduleMusicBreath(start,end);
        },
      });
      let lastStress=-1,stressCycles=0,worldOnset=null;
      const step = () => {
        if (boss && ctx.currentTime > .7) engine.setScene({ bossPhase: 3 });
        engine.scheduleUntil(Math.min(stop,ctx.currentTime+.12));
        if(cue.stress&&gate&&worldOnset===null&&ctx.currentTime>=gate.start-.10){
          if(!worldFx.play(ctx,m.sfxBus,'chain',45,40,600,false,false,1,m.sfxWetBus,1))
            throw Error('Failed to sound world during P3');
          worldOnset=ctx.currentTime;
        }
        if(cue.stress&&engine.snapshot().bossPhase===3&&ctx.currentTime-lastStress>=.32){
          lastStress=ctx.currentTime;
          const blast=worldFx.play(ctx,m.sfxBus,'blast',40,40,600,false,false,1,m.sfxWetBus,48);
          const collapse=worldFx.play(ctx,m.sfxBus,'collapse',40,40,600,false,false,1,m.sfxWetBus,1);
          const heartbeat=worldFx.play(ctx,m.sfxBus,'heartbeat',40,40,600,false,false,1,m.sfxWetBus,1);
          if(blast&&collapse&&heartbeat)stressCycles++;
          m.triggerImpactDuck(1);
        }
      };
      const pumps = [];
      step();
      for (let t = settle+.08; t < stop; t += .08) pumps.push(ctx.suspend(t).then(() => {
        step();
        return ctx.resume();
      }));
      await ctx.resume();
      const audio=await rendering;
      await Promise.all(pumps);
      const state=engine.snapshot();
      const channels=Array.from({length:8},(_,k)=>audio.getChannelData(k));
      const pcm=new Float32Array(audio.length*2);
      for(let i=0;i<audio.length;i++){
        pcm[i*2]=channels[0][i];pcm[i*2+1]=channels[1][i];
      }
      function power(pair,a,b){
        let sum=0,peak=0,samples=0;
        for(let i=Math.ceil(a*rate);i<Math.floor(b*rate);i++){
          for(let k=0;k<2;k++){
            const v=channels[2*pair+k][i];
            if(!Number.isFinite(v))throw Error('Invalid lane PCM');
            peak=Math.max(peak,Math.abs(v));
            sum+=v*v;samples++;
          }
        }
        return {rms:Math.sqrt(sum/samples),peak,samples};
      }
      const lanes=['master','musicAfterReturns','worldDryWet','musicWetReturn'];
      const window=(a,b)=>Object.fromEntries(lanes.map((name,i)=>[name,power(i,a,b)]));
      const release=window(stop,stop+ir.seconds);
      const endWindow=window(seconds-.10,seconds);
      const full=window(0,seconds);
      let breath=null;
      if(gate){
        const {start,end}=gate;
        const silent=i=>channels[2][i]===0&&channels[3][i]===0;
        let left=Math.floor((start+end)*.5*rate),right=left;
        while(left>0&&silent(left-1))left--;
        while(right<audio.length&&silent(right))right++;
        breath={start,end,worldOnset,programmedMs:(end-start)*1000,
          exactZeroFrames:right-left,zeroMs:(right-left)*1000/rate,
          pre:window(start-.05,start),inside:window(start+.004,end-.001),post:window(end,end+.05)};
      }
      const bytes = new Uint8Array(pcm.buffer);
      let binary = '';
      for (let p = 0; p < bytes.length; p += 8192) binary += String.fromCharCode(...bytes.subarray(p, p+8192));
      worldFx.reset();engine.resetScene();
      return { stressCycles,pcm:btoa(binary),frames:audio.length,state,space,ir,startTime,
        voiceSeconds,releaseSeconds,tailSeconds,release,endWindow,full,breath };
    }, { cue, rate });
    assert.ok(data.endWindow.master.peak<1e-4, cue.id+' truncated tail');
    assert.equal(data.state.cueId, cue.id, cue.id+' did not play its own production cue');
    assert.ok(data.startTime>=.12 && data.full.musicWetReturn.rms>0 && data.release.musicWetReturn.rms>0);
    if (cue.id==='boss_crucible'){
      assert.equal(data.state.transposeSemitones,1);
      const b=data.breath;
      assert.ok(Math.abs(b.programmedMs-104)<.01 && b.zeroMs>=100 && b.zeroMs<105,JSON.stringify(b));
      assert.equal(b.inside.musicAfterReturns.peak,0);
      assert.equal(b.inside.musicWetReturn.peak,0);
      assert.ok(Math.abs(b.exactZeroFrames-.101*rate)<=1);
      assert.ok(b.pre.musicWetReturn.rms>0 && b.post.musicWetReturn.rms>0);
      assert.ok(b.pre.musicAfterReturns.rms>.001 && b.post.musicAfterReturns.rms>.001);
      if(cue.stress){
        assert.ok(b.worldOnset<b.start && b.inside.worldDryWet.rms>.001 && b.inside.master.rms>.001);
      }else {
        assert.equal(data.full.worldDryWet.peak,0);
        assert.ok(b.inside.master.rms<.01);
      }
    }
    const bytes=Buffer.from(data.pcm,'base64'),seconds=data.frames/rate;
    assert.equal(bytes.length,8*data.frames);
    const metrics=stats(bytes);
    assert.ok(metrics.pcmRmsDbFS>-60 && metrics.clippedSamples===0,cue.id+' missing signal or clipped');
    const {pcm,state,...timing}=data;
    rows.push({...cue,...timing,startSeconds:cue.stress?null:offset,seconds,realizedBpm:state.bpm,...metrics});
    if(!cue.stress){offset+=seconds;if(audition)chunks.push(bytes);}
    else assert.ok(data.stressCycles>=4,'Boss stress fixture did not reach sustained concurrent SFX');
    console.log(cue.id,data.space,data.ir.seconds,'s IR; wet release RMS',data.release.musicWetReturn.rms,
      'dBTP',metrics.samplePeak4xDbTP.toFixed(2),'LUFS',metrics.integratedLUFS);
  }
  const cues=rows.filter(c=>!c.stress),stress=rows.find(c=>c.stress);
  assert.equal(new Set(cues.map(row => row.excerptSha256)).size, 24);
  assert.ok(rows.every(c=>c.samplePeak4xDbTP<0),'near true peak exceeded full scale');
  assert.deepEqual(errors, []);
  for(const id of ['MINES','FLOODED','CORROSIVE','FOUNDRY','FROZEN_VAULT','CRYSTAL_HALL','SANCTUM','BOSS']){
    const expected=id==='BOSS'?'CATHEDRAL_HALL':id;
    assert.ok(cues.some(c=>c.zone===id&&c.space===expected));
  }
  const report = { passed: true, method: 'Production MusicEngine and AudioMixer, unnormalized OfflineAudioContext',
    pcm:'Stereo f32le. Peak, clips (>=.999), RMS, 4x resampled peak, EBU R128 and SHA use identical unfaded bytes.',
    lanes:'One 8-channel render. Master post limiter; music after returns and world dry+wet before master; music wet.',
    source:'Context room from production AudioEnvironment; unbound narrative cues in MINES. No normalization.',
    impulseTests, plaque, browser: browser.version(), rate, channels: 2, count: cues.length,
    durationSeconds: offset, cues, stress };
  await writeFile(resolve(out,'ost24-audio-audit.json'),JSON.stringify(report,null,2)+'\n');
  if(plaque)await writeFile(resolve(out,'phase-16-audio-audit.json'),JSON.stringify(report,null,2)+'\n');
  if(audition)ffmpeg(['-v','error','-y','-f','f32le','-ac','2','-ar',String(rate),'-i','pipe:0',
    '-codec:a','libmp3lame','-b:a','160k','-metadata','title=MiniNoita | Crystal Atlas',
    resolve(out,'OST24-炼金奇幻试听.mp3')],Buffer.concat(chunks));
  console.log('All', cues.length, 'production cues captured;', offset.toFixed(2), 'seconds.');
} finally {
  await browser?.close();
  await server.close();
}
