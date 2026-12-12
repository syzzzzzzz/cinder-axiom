import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { createServer } from 'vite';
import { chromium } from 'playwright-core';

const out = process.argv[2] || 'artifacts/phase-11';
const server = await createServer({ logLevel:'error', server:{ host:'127.0.0.1',port:0,hmr:false } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--disable-webgl','--no-sandbox'],
  });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('http://127.0.0.1:' + server.httpServer.address().port);
  await page.waitForFunction(() => !!window.__GAME_API__);
  await page.locator('canvas').first().click({force:true});
  await page.waitForFunction(() => window.__DEBUG_METRICS__.audio.state === 'running');
  const states = [];
  for (const [track,bpm,layer,underwater] of [
    ['mines',122,3,false],['frozen_crystal',114,2,true],
    ['boss_crucible',150,3,false],['sanctum',84,0,false],
  ]) {
    const intensity = [0.1,0.38,0.67,1][layer];
    await page.evaluate(([id,n,wet]) => window.__GAME_API__.setMusicState(id,n,wet), [track,intensity,underwater]);
    await page.waitForFunction(([id,tempo,level]) => {
      const s = window.__DEBUG_METRICS__.audio.track;
      return s.trackId === id && s.bpm === tempo && s.layer === level;
    }, [track,bpm,layer], {timeout:15000});
    const s = await page.evaluate(() => window.__DEBUG_METRICS__.audio.track);
    assert.equal(s.source,'Synth Engine');
    if (underwater) assert.equal(s.cutoff,420);
    if (track === 'boss_crucible') assert.equal(s.transposeSemitones,1);
    states.push({track,bpm,layer,underwater,source:s.source,transpose:s.transposeSemitones});
  }
  const before = await page.evaluate(() => window.__DEBUG_METRICS__.audio.renderedEvents);
  await page.evaluate(() => window.__GAME_API__.testSfxCombo('breach',6));
  await page.waitForFunction(n => window.__DEBUG_METRICS__.audio.renderedEvents - n >= 6,before);
  const after = await page.evaluate(() => window.__DEBUG_METRICS__.audio.renderedEvents);
  assert.equal(await page.locator('[data-audio-controls]').first().locator('input[type=range]').count(),3);
  assert.deepEqual(errors,[]);
  await mkdir(out,{recursive:true});
  await writeFile(out+'/audio-live-browser.json', JSON.stringify({
    passed:true, audioContext:'native Chromium', graphics:'disabled for isolated audio smoke',
    states, auditionEvents:after-before, consoleErrors:errors,
  },null,2)+'\n');
} finally {
  try { await browser?.close(); } finally { await server.close(); }
}
