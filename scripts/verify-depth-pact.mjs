// Live Chromium check of the Depth 2 pact offer: it appears at the Depth 1 shrine only,
// reads as a one-sentence choice, fits the smallest Android landscape and reaches Depth 2 once.
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { preview } from 'vite';
import { chromium } from 'playwright-core';
import tools from './audio-browser.cjs';
import { waitForGame } from './browser-ready.mjs';

const server = await preview({ build: { outDir: process.env.UI_DIST || 'dist' }, preview: { host: '127.0.0.1', port: 0 } });
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({
  executablePath: tools.audioBrowser(chromium),
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const SEED = 'PACT-SEED-01';
const profiles = [[1280,720,false],[844,390,true],[788,359,true]]
  .filter(([w,h]) => !process.env.UI_PROFILE || `${w}x${h}`===process.env.UI_PROFILE);
const pressed = page => page.locator('#depthPacts button').evaluateAll(nodes =>
  Object.fromEntries(nodes.map(n => [n.dataset.pact, n.getAttribute('aria-pressed')])));
const results = [];
try {
  for (const [width,height,mobile] of profiles) {
    const context = await browser.newContext({ viewport:{width,height}, hasTouch:mobile, isMobile:mobile, deviceScaleFactor:mobile?3:1 });
    const page = await context.newPage();
    page.setDefaultTimeout(60000);
    const errors=[];
    page.on('pageerror', e=>errors.push(e.message));
    try {
      await page.goto(url+'?skipBench=1'+(mobile?'&native=android&touch=1':''));
      await waitForGame(page);
      await page.evaluate(async seed => {
        const api = window.__GAME_API__;
        await api.startRoguelike(seed, { starterKit: 'oil' });
        api.setPaused(true);
        const d = window.__MININOITA__.dungeon;
        d.wizard.player.reset(d.layout.exit.x, d.layout.exit.y);
        api.stepTicks(1);
        d.enter();
        api.setPaused(true);
      }, SEED);
      const run = () => page.evaluate(() => {
        const d = window.__MININOITA__.dungeon, panel = document.querySelector('#dungeonRest');
        return { state: d.run.state, floor: d.run.floor, pact: d.run.pact, mutators: [...d.run.mutatorIds],
          radiusScale: d.sim.explosions.radiusScale, note: document.querySelector('#restNote').textContent,
          fits: panel.scrollHeight <= innerHeight + 1, scrollHeight: panel.scrollHeight, innerHeight,
          label: document.querySelector('#floorLabel').textContent };
      });
      await page.locator('#depthPacts').waitFor({state:'visible'});
      let s = await run();
      assert.equal(s.state,'rest'); assert.equal(s.floor,1);
      assert.equal(s.pact,null); assert.deepEqual(s.mutators,[]);
      assert.match(s.note,/无异变/);
      assert.deepEqual(await pressed(page), {ACID_DRIP:'false',VOLATILE_PRESSURE:'false',skip:'true'});
      assert.equal(await page.locator('#depthPacts button span').first().textContent(),'二层的天花板会周期性滴落酸液，沾到会腐蚀受伤。');
      assert.equal(await page.locator('#depthPacts button span').nth(1).textContent(),'二层所有爆炸的范围和冲击都会增强，油火与火药会炸得更大更远。');
      const choose = async id => {
        const b = page.locator(`#depthPacts [data-pact=${id}]`), r = await b.boundingBox();
        assert.ok(r && r.height >= 38, id+' touch target');
        if (mobile) await page.touchscreen.tap(r.x+r.width/2,r.y+r.height/2); else await b.click();
      };
      await choose('ACID_DRIP');
      s = await run();
      assert.equal(s.pact,'ACID_DRIP'); assert.deepEqual(s.mutators,[]); assert.match(s.note,/酸雨渗透/);
      assert.deepEqual(await pressed(page), {ACID_DRIP:'true',VOLATILE_PRESSURE:'false',skip:'false'});
      await choose('skip');
      s = await run();
      assert.equal(s.pact,null); assert.match(s.note,/无异变/);
      await choose('VOLATILE_PRESSURE');
      s = await run();
      assert.equal(s.pact,'VOLATILE_PRESSURE'); assert.match(s.note,/高爆气压/);
      assert.ok(s.fits, JSON.stringify({width,height,scrollHeight:s.scrollHeight,innerHeight:s.innerHeight}));
      const card = page.locator('#rewardGrid button').first();
      if (mobile) { const r = await card.boundingBox(); await page.touchscreen.tap(r.x+r.width/2,r.y+r.height/2); }
      else await card.click();
      const onward = page.locator('#descendFloor');
      if (mobile) { const r = await onward.boundingBox(); await page.touchscreen.tap(r.x+r.width/2,r.y+r.height/2); }
      else await onward.click();
      await page.waitForFunction(() => {
        const s = window.__GAME_API__.getState();
        return s.depth === 2 && !s.paused && s.ticks > 0;
      }, null, { timeout: 90000 });
      s = await run();
      assert.equal(s.floor,2); assert.equal(s.pact,'VOLATILE_PRESSURE');
      assert.deepEqual(s.mutators,['VOLATILE_PRESSURE']); assert.equal(s.radiusScale,1.25);
      assert.match(s.label,/高爆气压/);
      assert.equal(await page.locator('#depthPacts').isVisible(),false,'the offer closes after the descent');
      assert.deepEqual(errors,[]);
      const result={width,height,mobile,fits:s.fits,scrollHeight:s.scrollHeight,pact:s.pact,mutators:s.mutators,radiusScale:s.radiusScale};
      results.push(result); console.log(JSON.stringify(result));
    } finally { await context.close(); }
  }
  if (process.argv[2]) await writeFile(process.argv[2],JSON.stringify({browser:browser.version(),results},null,2)+'\n');
} finally { await browser.close(); await server.close(); }
