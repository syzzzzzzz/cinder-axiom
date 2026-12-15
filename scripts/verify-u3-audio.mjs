// Isolated audio audit. Timestamp real starts on the live Chromium Web Audio clock, not wall-clock frames.
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import paths from './audio-browser.cjs';

const server = await createServer({logLevel:'error',server:{host:'127.0.0.1',port:0,hmr:false}});
const errors = [], scenes = [], settings = [];
let browser;
try {
  await server.listen();
  browser = await chromium.launch({
    executablePath: paths.audioBrowser(chromium), args: ['--no-sandbox','--disable-webgl','--disable-dev-shm-usage'],
  });
  const url = 'http://127.0.0.1:' + server.httpServer.address().port + '/?skipBench=1';
  for (const [width,height,hasTouch] of [[1280,720,false],[844,390,true],[915,412,true],[390,844,true]]) {
    const page = await browser.newPage({viewport:{width,height},hasTouch,isMobile:hasTouch});
    page.setDefaultTimeout(15000);
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(url + (hasTouch ? '&native=android&touch=1' : ''));
    await page.waitForFunction(() => !!window.__GAME_API__);
    await page.evaluate(async () => {
      const {SfxEmitter} = await import('/src/audio/SfxEmitter.ts');
      const {SynthInstruments} = await import('/src/audio/SynthInstruments.ts');
      const {audioMixer} = await import('/src/audio/AudioMixer.ts');
      window.mixer = audioMixer;
      window.counts = {};
      function log(id) { window.counts[id] = (window.counts[id] || 0) + 1; }
      const play = SfxEmitter.prototype.play;
      SfxEmitter.prototype.play = function(...args) {
        const sounded = play.apply(this,args);
        if (sounded) log(args[2]);
        return sounded;
      };
      for (const key of ['drum','pad','veil','glass','harp','marimba','bass']) {
        const original = SynthInstruments.prototype[key];
        SynthInstruments.prototype[key] = function(...args) {
          log(key === 'drum' ? args[0] : key);
          return original.apply(this,args);
        };
      }
    });
    await page.keyboard.press('Shift');
    await page.waitForFunction(() => window.mixer.state === 'running');
    for (const biomeId of hasTouch ? ['CORROSIVE'] : ['MENU','CORROSIVE','FROZEN_VAULT']) {
      if (biomeId !== 'MENU') await page.evaluate(async biomeId => {
        const api = window.__GAME_API__;
        await api.startRoguelike('AUDIT-PLAIN', {biomeId,starterKit:'oil'});
        api.setPaused(false);
      },biomeId);
      if (hasTouch) continue;
      const begin = await page.evaluate(() => { window.counts = {}; return window.mixer.ctx.currentTime; });
      await page.waitForFunction(t => window.mixer.ctx.currentTime >= t+10, begin, {polling:80});
      const report = await page.evaluate(start => ({
        seconds:window.mixer.ctx.currentTime-start, voices:window.counts, cue:window.__DEBUG_METRICS__.audio.track.cueId,
      }),begin);
      console.log(biomeId, JSON.stringify(report));
      assert.ok(report.voices.veil > 0 && report.voices.pad > 0, 'quiet does not mean muted');
      for (const id of ['spark','wood','pixel','pop','CHat','OHat','Rim','heartbeat','marimba','harp','glass']) {
        assert.equal(report.voices[id] ?? 0, 0, biomeId + ': ' + id);
      }
      for (const id of ['stress','collapse','splash','discovery']) assert.ok((report.voices[id] ?? 0) <= 1,id);
      scenes.push({biomeId,...report});
    }

    const press = el => hasTouch ? el.tap() : el.click();
    if (hasTouch) {
      const pause = page.locator('[data-touch-id=pause]');
      await pause.waitFor();
      const box = await pause.boundingBox();
      // The on-press action removes its own HUD before touchend, so never retry the same finger.
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    } else await page.keyboard.press('Escape');
    const closedMixer = page.locator('#pauseAudio:not([open]) > summary');
    if (await closedMixer.count()) await press(closedMixer);
    const rows = page.locator('[data-audio-controls=pause] .mix-track');
    await rows.first().waitFor();
    assert.equal(await rows.count(),3);
    const labels = ['背景音乐','物理与战斗音效','界面提示音'];
    const values = [];
    for (let i = 0; i < labels.length; ++i) {
      const row = rows.nth(i), label = row.locator('label');
      assert.ok((await label.innerText()).includes(labels[i]));
      const layout = await label.evaluate(n => ({
        font:parseFloat(getComputedStyle(n).fontSize), overflow:n.scrollWidth-n.clientWidth,
      }));
      assert.ok(layout.font >= 13 && layout.overflow <= 1,JSON.stringify(layout));
      const input = row.locator('input');
      await input.focus();
      await page.keyboard.press('End');
      for (let step = 0; step <= i; step++) await page.keyboard.press('ArrowLeft');
      assert.equal(await input.inputValue(), String(99-i));
      values.push(99-i);
      const mute = row.locator('button');
      await press(mute);
      assert.equal(await mute.getAttribute('aria-pressed'),'true');
      if (i !== 1) await press(mute);
    }
    await page.waitForFunction(() => {
      const {musicBus,sfxBus,sfxWetBus,uiBus} = window.mixer;
      return musicBus.gain.value > .989 && sfxBus.gain.value < .001 &&
        sfxWetBus.gain.value < .001 && uiBus.gain.value > .969;
    });
    await page.reload();
    await page.waitForFunction(() => !!window.__GAME_API__);
    const saved = await rows.evaluateAll(rows => rows.map(n => ({
      volume: Number(n.querySelector('input').value), muted:n.querySelector('button').getAttribute('aria-pressed'),
    })));
    assert.deepEqual(saved, values.map((volume,i) => ({volume,muted:String(i===1)})));
    settings.push({width,height,hasTouch,saved});
    console.log(JSON.stringify(settings.at(-1)));
    await page.close();
  }
  assert.deepEqual(errors,[]);
  const report = {browser:browser.version(),audio:'live native Web Audio, WebGL disabled',scenes,settings,errors};
  if (process.argv[2]) await writeFile(process.argv[2],JSON.stringify(report,null,2)+'\n');
} finally {
  await browser?.close();
  await server.close();
}
