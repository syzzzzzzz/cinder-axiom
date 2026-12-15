// Exercise the real shrine and loading path in a production bundle. Position at the exit to
// isolate pact selection from combat. Boss / victory transitions are covered by verify-standard-save.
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
      const shrine = async (start = 0) => {
        await page.evaluate(async ({seed, start}) => {
          const api = window.__GAME_API__;
          if (start) await api.startRoguelike(seed, { starterKit: 'oil', direct: start === 5 });
          api.setPaused(true);
          const d = window.__MININOITA__.dungeon;
          d.wizard.player.reset(d.layout.exit.x, d.layout.exit.y);
          api.stepTicks(1);
          d.enter();
          api.setPaused(true);
        }, {seed: SEED, start});
        await page.locator('#depthPacts').waitFor({state:'visible'});
      };
      await shrine(1);
      const run = () => page.evaluate(() => {
        const d = window.__MININOITA__.dungeon, panel = document.querySelector('#dungeonRest');
        return { state: d.run.state, floor: d.run.floor, pact: d.run.pact, mutators: [...d.run.mutatorIds],
          radiusScale: d.sim.explosions.radiusScale, note: document.querySelector('#restNote').textContent,
          fits: panel.scrollHeight <= innerHeight + 1, scrollHeight: panel.scrollHeight, innerHeight,
          label: document.querySelector('#floorLabel').textContent };
      });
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
      const go = async depth => {
        const card = page.locator('#rewardGrid button').first();
        if (mobile) { const r = await card.boundingBox(); await page.touchscreen.tap(r.x+r.width/2,r.y+r.height/2); }
        else await card.click();
        const onward = page.locator('#descendFloor');
        if (mobile) { const r = await onward.boundingBox(); await page.touchscreen.tap(r.x+r.width/2,r.y+r.height/2); }
        else await onward.click();
        await page.waitForFunction(target => {
          const s = window.__GAME_API__.getState();
          return s.depth === target && !s.paused && s.ticks > 0;
        }, depth, { timeout: 90000 });
      };
      await go(2);
      s = await run();
      assert.equal(s.floor,2); assert.equal(s.pact,'VOLATILE_PRESSURE');
      assert.deepEqual(s.mutators,['VOLATILE_PRESSURE']); assert.equal(s.radiusScale,1.25);
      assert.match(s.label,/高爆气压/);
      assert.equal(await page.locator('#depthPacts').isVisible(),false,'the offer closes after the descent');
      const depth2 = s;
      await shrine();
      assert.deepEqual(await pressed(page), {VOLATILE_PRESSURE:'false',PERPETUAL_DARKNESS:'false',skip:'true'});
      await choose('PERPETUAL_DARKNESS');
      assert.deepEqual((await run()).mutators, ['VOLATILE_PRESSURE']);
      await go(3);
      const depth3 = await run();
      assert.deepEqual(depth3.mutators, ['PERPETUAL_DARKNESS']);
      assert.equal(depth3.radiusScale, 1);
      await shrine(5);
      const menu = await pressed(page);
      assert.equal(Object.values(menu).filter(v => v === 'true').length, 2);
      const pair = ['VOLATILE_PRESSURE','PERPETUAL_DARKNESS'];
      await choose('skip');
      assert.equal((await pressed(page)).skip, 'true');
      for (const id of pair) await choose(id);
      const picked = await pressed(page);
      for (const id of pair) assert.equal(picked[id], 'true');
      const depth6Menu = await run();
      assert.ok(depth6Menu.fits, JSON.stringify({width,height,depth6Menu}));
      await go(6);
      const depth6 = await run();
      assert.deepEqual(depth6.mutators, pair);
      assert.equal(depth6.radiusScale, 1.25);
      assert.deepEqual(errors,[]);
      const result={width,height,mobile,depth2:depth2.mutators,depth3:depth3.mutators,depth6:depth6.mutators,
        fits:depth6Menu.fits,scrollHeight:depth6Menu.scrollHeight,radiusScale:depth6.radiusScale};
      results.push(result); console.log(JSON.stringify(result));
    } finally { await context.close(); }
  }
  if (process.argv[2]) await writeFile(process.argv[2],JSON.stringify({browser:browser.version(),results},null,2)+'\n');
} finally { await browser.close(); await server.close(); }
