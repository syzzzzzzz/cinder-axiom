// Capture every public cue through the production Web Audio graph. MP3 excerpts are not release assets.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import browserTools from './audio-browser.cjs';
import { ffmpeg, db, measure } from './audio-pcm-meter.mjs';

const out = resolve(process.argv[2] ?? 'artifacts');
const rate = 44100;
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
  await page.route(url, route => route.fulfill({ contentType: 'text/html', body: '<title>Album audio fixture</title>' }));
  await page.goto(url);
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
      const seconds = boss ? 7.40 : 5.0;
      const ctx = new OfflineAudioContext(2, Math.ceil(seconds * rate), rate);
      const m = new AudioMixer(), engine = new MusicEngine();
      if(cue.stress){ m.bgmVolume=1;m.sfxVolume=1; }
      m.attach(ctx);
      const { SfxEmitter }=await import('/src/audio/SfxEmitter.ts');
      const worldFx=new SfxEmitter();
      worldFx.listener(40,40,128);
      m.setSpace('TIGHT_TUNNEL');
      const intensity = cue.zone === 'SANCTUM' || cue.id === 'sanctum' ? .12 : .68;
      engine.setScene({ mode: 'ROGUELIKE', cueId: cue.id, intensity, bossPhase: boss ? 2 : 0 });
      engine.attach(ctx, m.musicBus, n => engine.activeAudioNodes + n <= 96, {
        bassBus: m.bassBus, padBus: m.bassBus ?? m.musicBus, subBus: m.subBus,
        glassWetBus: m.glassWetBus, snareWetBus: m.snareWetBus,
        triggerKick: t => m.triggerKickSidechain(t),
        setMusicCutoff: t => m.setMusicCutoff(t),
        scheduleMusicBreath: (start,end) => m.scheduleMusicBreath(start,end),
      });
      let lastStress=-1,stressCycles=0;
      const step = () => {
        if (boss && ctx.currentTime > .7) engine.setScene({ bossPhase: 3 });
        engine.scheduleUntil(Math.min(seconds - .1, ctx.currentTime + .12));
        if(cue.stress&&engine.snapshot().bossPhase===3&&ctx.currentTime-lastStress>=.32){
          lastStress=ctx.currentTime;stressCycles++;
          worldFx.play(ctx,m.sfxBus,'blast',40,40,600,false,false,1,m.sfxWetBus,48);
          worldFx.play(ctx,m.sfxBus,'collapse',40,40,600,false,false,1,m.sfxWetBus,1);
          worldFx.play(ctx,m.sfxBus,'heartbeat',40,40,600,false,false,1,m.sfxWetBus,1);
          m.triggerImpactDuck(1);
        }
      };
      const pumps = [];
      step();
      for (let t = .08; t < seconds; t += .08) pumps.push(ctx.suspend(t).then(() => {
        step();
        return ctx.resume();
      }));
      const audio = await ctx.startRendering();
      await Promise.all(pumps);
      const state = engine.snapshot();
      const left = audio.getChannelData(0), right = audio.getChannelData(1);
      const pcm = new Float32Array(audio.length * 2);
      let peak = 0, power = 0, clipped = 0;
      for (let i = 0; i < audio.length; i++) {
        const fade = Math.min(1, (audio.length - i - 1) / (.09 * rate));
        for (let ch = 0; ch < 2; ch++) {
          const s = (ch ? right[i] : left[i]);
          if (!Number.isFinite(s)) throw Error('Non-finite sample');
          clipped += Number(Math.abs(s) >= .999);
          peak = Math.max(peak, Math.abs(s));
          power += s * s;
          pcm[2*i+ch] = s * fade;
        }
      }
      const bytes = new Uint8Array(pcm.buffer);
      let binary = '';
      for (let p = 0; p < bytes.length; p += 8192) binary += String.fromCharCode(...bytes.subarray(p, p+8192));
      worldFx.reset();engine.resetScene();
      return { stressCycles, pcm: btoa(binary), frames: audio.length, peak, clipped, rms: Math.sqrt(power / pcm.length), state };
    }, { cue, rate });
    assert.equal(data.state.cueId, cue.id, cue.id + ' did not play its own production cue');
    assert.ok(data.rms > .001 && data.clipped === 0, cue.id + ' missing signal or clipped');
    if (cue.id === 'boss_crucible') assert.equal(data.state.transposeSemitones, 1);
    const bytes = Buffer.from(data.pcm, 'base64'), seconds = data.frames/rate;
    rows.push({ ...cue, startSeconds: cue.stress?null:offset, seconds, pcmRmsDbFS: db(data.rms),
      peakDbFS: db(data.peak), clippedSamples: data.clipped, realizedBpm: data.state.bpm,
      stressCycles:data.stressCycles, ...measure(bytes,rate),
      excerptSha256: createHash('sha256').update(bytes).digest('hex') });
    if(!cue.stress){offset += seconds;chunks.push(bytes);}
    else assert.ok(data.stressCycles>=4,'Boss stress fixture did not reach sustained concurrent SFX');
    console.log(cue.id, data.rms.toFixed(4), 'peak', db(data.peak).toFixed(2));
  }
  const cues=rows.filter(c=>!c.stress),stress=rows.find(c=>c.stress);
  assert.equal(new Set(cues.map(row => row.excerptSha256)).size, 24);
  assert.ok(rows.every(c=>c.samplePeak4xDbTP<0),'near true peak exceeded full scale');
  assert.deepEqual(errors, []);
  const report = { passed: true, method: 'Production MusicEngine and AudioMixer, unnormalized OfflineAudioContext',
    browser: browser.version(), rate, channels: 2, count: cues.length, durationSeconds: offset, cues, stress };
  await writeFile(resolve(out,'ost24-audio-audit.json'),JSON.stringify(report,null,2)+'\n');
  ffmpeg(['-v','error','-y','-f','f32le','-ac','2','-ar',String(rate),'-i','pipe:0',
    '-codec:a','libmp3lame','-b:a','160k','-metadata','title=MiniNoita | Crystal Atlas',
    resolve(out,'OST24-炼金奇幻试听.mp3')],Buffer.concat(chunks));
  console.log('All', cues.length, 'production cues captured;', offset.toFixed(2), 'seconds.');
} finally {
  await browser?.close();
  await server.close();
}
