// Dist-only browser probe. The public arena jump, profile fixture and controlled hits are deliberately assisted.
// Use after npm test and npm run build. No DOM, scene factory, simulation or save implementation is replaced.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { preview } from 'vite';
import { chromium } from 'playwright-core';
import tools from './audio-browser.cjs';
const require = createRequire(import.meta.url);
const { allChains } = require('../.test-build/lore/ClueChainRegistry');
const { PARTS } = require('../.test-build/gameplay/ModularWeapons');
const fixture = {
  counts: Object.fromEntries(allChains.slice(0, 18).map(c => [c.id, 4])),
  known: Object.keys(PARTS),
};
const server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } });
let browser;
function audit(selector) {
  const panel = document.querySelector(selector);
  if (!panel) throw Error(selector + ' absent');
  const visible = [...panel.querySelectorAll('button,summary')].map(b => b.getBoundingClientRect())
    .filter(r => r.width && r.height);
  let collisions = 0;
  for (const [i, a] of visible.entries()) for (const b of visible.slice(i+1)) {
    if (Math.min(a.right,b.right)>Math.max(a.left,b.left) && Math.min(a.bottom,b.bottom)>Math.max(a.top,b.top)) {
      collisions++;
    }
  }
  return { overflowX: panel.scrollWidth-panel.clientWidth, overflowY: panel.scrollHeight-panel.clientHeight,
    controls: visible.length, collisions };
}
async function verify(viewport, lang, truth) {
  const ctx = await browser.newContext({ viewport, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const clock = new Date('2026-09-01T00:00:00Z');
  await page.clock.install({ time: clock });
  await page.clock.pauseAt(new Date(+clock + 1000));
  await page.addInitScript(profile => {
    localStorage.setItem('cinder.onboarding.v1', 'done');
    if (profile) {
      localStorage.setItem('cinder-axiom.parts.v1', JSON.stringify({ known: profile.known }));
      localStorage.setItem('cinder-axiom.clues.v1', JSON.stringify({ version: 1, counts: profile.counts }));
    }
  }, truth ? fixture : null);
  await page.goto(server.resolvedUrls.local[0] + '?skipBench=1&lang=' + lang);
  await page.waitForFunction(() => !!window.__GAME_API__, null, { polling: 50, timeout: 25000 });
  const click = async selector => {
    const r = await page.locator(selector).first().boundingBox();
    assert.ok(r && r.width && r.height, selector);
    if (selector.startsWith('#ending')) assert.equal(await page.evaluate(r => {
      const el = document.elementFromPoint(r.x+r.width/2, r.y+r.height/2);
      return el?.id;
    },r), selector.slice(1));
    await page.touchscreen.tap(r.x+r.width/2, r.y+r.height/2);
    await page.clock.fastForward(17);
  };
  await page.keyboard.press('j');
  await click('[data-category="chains"]');
  assert.equal(await page.locator('.clue-sheet nav button').count(), 6);
  assert.equal(await page.locator('.clue-sheet details').count(), 4);
  await click('.clue-sheet summary');
  assert.equal(await page.locator('.clue-sheet details[open]').count(), 1);
  const clues = await page.evaluate(audit, '#compendiumModal');
  assert.equal(clues.collisions + clues.overflowX + clues.overflowY, 0, JSON.stringify(clues));
  await page.keyboard.press('j');
  await page.evaluate(() => {
    const api = window.__GAME_API__;
    api.jumpToBoss();
    document.querySelector('#skipStory').click();
    api.setPaused(true);
    api.stepTicks(1);
  });
  await page.evaluate(()=>{
    const b=window.__MININOITA__.dungeon.boss;
    b.core.hurt(300,'ACID_FLASK');
    b.core.hurt(540,'SPARK_BOLT');
    window.__GAME_API__.stepTicks(1);
  });
  await page.clock.fastForward(100);
  const line = await page.evaluate(() => {
    const n = document.querySelector('#bossDrama');
    const rect = n.getBoundingClientRect();
    const overlaps = ['#wizardHUD','#tacticalMapDock'].filter(id => {
      const b = document.querySelector(id).getBoundingClientRect();
      return Math.min(rect.right,b.right)>Math.max(rect.left,b.left) &&
        Math.min(rect.bottom,b.bottom)>Math.max(rect.top,b.top);
    });
    return { text:n.textContent, height:rect.height, pointer:getComputedStyle(n).pointerEvents,
      overflow:n.scrollWidth-n.clientWidth, overlaps };
  });
  assert.ok(line.height > 0 && line.height <= 36 && line.pointer === 'none', JSON.stringify(line));
  assert.equal(line.overflow, 0, JSON.stringify(line));
  assert.deepEqual(line.overlaps, []);
  assert.match(line.text,lang==='en'?/Corona/:/日冕/);
  await page.evaluate(() => {
    const b = window.__MININOITA__.dungeon.boss;
    b.core.hurt(420,'SPARK_BOLT');
    window.__GAME_API__.stepTicks(1);
  });
  assert.match(await page.locator('#bossDrama').textContent(), lang === 'en' ? /Laws melt/ : /规则正在/);
  // Assisted summary fixture: three generic environment kills and one direct,
  // no specific chain/breach/backdraft. The actual ending must use the run-wide ratio.
  await page.evaluate(() => {
    const d = window.__MININOITA__.dungeon;
    d.run.kills = 4; d.run.envKills = 3;
  });
  const activated = await page.evaluate(() => {
    const d = window.__MININOITA__.dungeon, b = d.boss;
    b.core.hurt(500,'SPARK_BOLT');
    window.__GAME_API__.stepTicks(1);
    return !!b.reconstruction;
  });
  assert.equal(activated, truth);
  if (truth) {
    assert.match(await page.locator('#bossDrama').textContent(), lang === 'en' ? /Observer/ : /观测者/);
    await page.evaluate(() => {
      const b = window.__MININOITA__.dungeon.boss;
      b.core.hurt(15,'CRYO_JET');
      b.core.hurt(15,'环境电弧');
      b.core.hurt(450,'SPARK_BOLT');
      window.__GAME_API__.stepTicks(1);
    });
  } else {
    await page.evaluate(() => {
      const d = window.__MININOITA__.dungeon, p = d.wizard.player;
      const r = d.tower.cathedral.portals.victory;
      p.x=r.x+2; p.y=r.y+2; p.vx=p.vy=0;
      d.camera.snap(d.sim.world,p.x,p.y);
      d.updateWindow();
    });
    await page.keyboard.press('e');
    await page.clock.fastForward(17);
    await click('#finishRun');
  }
  await click('#skipStory');
  const ending = await page.evaluate(audit, '#endingSequence');
  assert.equal(ending.collisions + ending.overflowX + ending.overflowY, 0, JSON.stringify(ending));
  assert.equal(ending.controls, truth ? 2 : 3);
  assert.ok(await page.evaluate(() => {
    const c = document.querySelector('#endingSequence canvas').getBoundingClientRect();
    const b = document.querySelector('#endingSequence section').getBoundingClientRect();
    return c.right <= b.left;
  }), 'canvas must not cover the ending text or controls');
  const displayed = await page.locator('#endingSequence output').textContent();
  const expected = await page.evaluate(() => Math.round(100 * window.__MININOITA__.dungeon.run.summary().envRatio));
  assert.ok(expected > 0, 'environmental fixture must remain represented');
  assert.match(displayed, new RegExp('(?:Field kills |物理击杀 )' + expected + '%'));
  const chapter = await page.locator('#endingSequence').getAttribute('data-ending');
  assert.equal(chapter, truth ? 'ending_true_axiom' : 'ending_ascend');
  assert.ok(await page.evaluate(() => {
    const c = document.querySelector('#endingSequence canvas');
    const data = c.getContext('2d').getImageData(c.width/2,c.height/2,1,1).data;
    return data[3] > 0 && data[0] + data[1] + data[2] > 50;
  }));
  await page.clock.fastForward(400);
  if (!truth && viewport.width === 844) {
    await click('#endingContinue');
    await page.evaluate(async () => {
      while (document.querySelector('.floor-loading')) await scheduler.yield();
    });
    assert.deepEqual(await page.evaluate(() => {
      const d = window.__MININOITA__.dungeon;
      return [d.run.floor,d.run.state,d.run.investigation.abyss];
    }), [5,'playing',true]);
    assert.equal(await page.locator('#endingSequence').count(),0);
    console.log(JSON.stringify({ viewport, lang, clues, line, chapter, ending, continuedDepth:5, errors }));
    assert.deepEqual(errors, []);
    if (!process.argv.includes('--with-variants')) return ctx.close();
    const variant = await page.evaluate(() => {
      const api = window.__GAME_API__;
      api.jumpToDepth(8);
      api.setPaused(true);
      api.stepTicks(1);
      return window.__MININOITA__.dungeon.boss?.variantId;
    });
    assert.equal(variant,'crucible_fission_corona');
    assert.match(await page.locator('#storyScene h2').textContent(), /裂变日冕/);
    await click('#skipStory');
    await page.evaluate(() => {
      const d = window.__MININOITA__.dungeon, b = d.boss, p = d.wizard.player;
      b.core.hurt(2000,'FIREBALL');
      b.core.hurt(820,'FIREBALL');
      window.__GAME_API__.stepTicks(1);
      b.core.hurt(500,'SPARK_BOLT');
      window.__GAME_API__.stepTicks(1);
      const r = d.tower.cathedral.portals.victory;
      p.x=r.x+2; p.y=r.y+2; p.vx=p.vy=0;
      d.camera.snap(d.sim.world,p.x,p.y);
      d.updateWindow();
    });
    await page.keyboard.press('e');
    await page.clock.fastForward(17);
    await click('#finishRun');
    await click('#skipStory');
    const deep = await page.evaluate(audit, '#endingSequence');
    assert.equal(deep.collisions + deep.overflowX + deep.overflowY, 0, JSON.stringify(deep));
    assert.equal(deep.controls, 3);
    assert.equal(await page.locator('#endingSequence').getAttribute('data-ending'), 'ending_abyss_conqueror');
    console.log(JSON.stringify({ viewport, lang, assistedDepthJump:8, variant, deep }));
    await page.clock.fastForward(400);
  }
  await click('#endingMenu');
  assert.equal(await page.locator('#endingSequence').count(), 0);
  assert.ok(await page.locator('#hubStart').isVisible());
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ viewport, lang, clues, line, chapter, ending, errors }));
  await ctx.close();
}
try {
  browser = await chromium.launch({ executablePath: tools.audioBrowser(chromium),
    args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
  console.log('Assist: D4 production arena jump + starting collection fixture + controlled damage/portal positioning');
  for (const viewport of [{ width:844, height:390 }, { width:915, height:412 }]) {
    await verify(viewport, 'zh-CN', false);
    await verify(viewport, 'en', true);
  }
} finally {
  await browser?.close();
  server.httpServer.close();
}
