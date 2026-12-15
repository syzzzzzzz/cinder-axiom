// Trusted browser input against the actual production menu, settings and dungeon.
// The only combat fixture is one stationary enemy placed by the production spawn API.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { preview } from 'vite';
import { chromium } from 'playwright-core';
import { waitForGame } from './browser-ready.mjs';
import tools from './audio-browser.cjs';

const outDir = process.env.FLOW_DIST || 'dist';
const meta = JSON.parse(await readFile(outDir + '/cinder-build.json', 'utf8'));
const server = await preview({ build: { outDir }, preview: { host: '127.0.0.1', port: 0 } });
const button = id => '#touch-controls [data-touch-id=' + id + ']';
const layoutKey = 'mininoita_touch_layout_v2';

async function check(browser, width, height) {
  const mobile = width < 1000;
  const context = await browser.newContext({ viewport:{ width, height }, isMobile:mobile,
    hasTouch:mobile, deviceScaleFactor:mobile ? 2 : 1 });
  try {
    const page = await context.newPage(), cdp = await context.newCDPSession(page), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    const at = selector => page.locator(selector).evaluate(e => {
      const b = e.getBoundingClientRect();
      if (!b.width || !b.height) throw Error('Missing ' + e.outerHTML.slice(0,120));
      return { x:Math.round(b.x+b.width/2), y:Math.round(b.y+b.height/2), id:1 };
    });
    const touch = (type,...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
    const tap = async selector => {
      const e = page.locator(selector);
      await e.scrollIntoViewIfNeeded();
      const p = await at(selector);
      if (mobile) await page.touchscreen.tap(p.x,p.y);
      else await page.mouse.click(p.x,p.y);
    };
    const advance = async n => { for (let i=0;i<n;i++) await page.clock.fastForward(18); };
    const snap = () => page.evaluate(() => {
      const { wizard:w, dungeon:d } = window.__MININOITA__;
      return { axis:w.input.touchAxis, casts:w.wands.casts, holding:w.casting, queued:w.fireTap,
        angle:+document.querySelector('#touch-controls').dataset.angle, aim:[w.aimX,w.aimY],
        hp:d.enemies.audioTargets.at(-1)?.hp, lastHit:d.enemies.audioTargets.at(-1)?.lastPlayerHitTick,
        dead:w.player.dead, zoom:visualViewport.scale };
    });
    await page.addInitScript(() => localStorage.setItem('cinder.onboarding.v1','done'));
    const origin = new Date('2026-01-02T00:00:00Z');
    await page.clock.install({time:origin});
    await page.clock.pauseAt(new Date(+origin + 1000));
    const enter = async () => {
      await page.goto(server.resolvedUrls.local[0] + '?skipBench=1' + (mobile?'&native=android&touch=1':''));
      await waitForGame(page);
      await tap('#hubUtility');
      await page.locator('#hubSeed').fill('AUDIT-PLAIN');
      await tap('#hubRun button[type=submit]');
      await page.locator('#runKitPicker [data-starter-kit=oil]').waitFor({state:'visible'});
      await tap('#runKitPicker [data-starter-kit=oil]');
      await advance(2);
      await page.clock.fastForward(225);
      assert.equal(await page.evaluate(() => window.__MININOITA__.dungeon.run.state),'playing');
    };
    const addEnemy = () => page.evaluate(() => {
      const { sim, wizard:w, dungeon:d } = window.__MININOITA__, p = w.player;
      if (!d.enemies.spawnOne(sim, 'STONE_TURRET', p.x+15,p.y-4)) throw Error('Blocked target');
      const e = d.enemies.audioTargets.at(-1);
      return { hp:e.hp, angle:Math.atan2(e.y+e.height/2-p.y-5,e.x+e.width/2-p.x-p.width/2) };
    });

    await enter();
    if (!mobile) {
      assert.ok(!await page.locator(button('stick')).isVisible());
      const enemy = await addEnemy();
      const {x,y} = await at('#world');
      await page.mouse.move(x+58,y+30);
      const aim = (await snap()).aim;
      const muzzleY = await page.evaluate(() => window.__MININOITA__.wizard.player.y+5);
      await page.keyboard.press('c');
      await advance(2);
      const keyboard = await snap();
      assert.equal(keyboard.casts,1);
      assert.deepEqual(keyboard.aim,aim);
      await advance(24);
      await page.mouse.click(x+58,y+30);
      await advance(2);
      const mouse = await snap();
      assert.deepEqual(mouse.aim,aim);
      assert.equal(mouse.casts,2);
      assert.ok(mouse.aim[1]>muzzleY && enemy.angle<0, 'manual aim below despite a target above');
      assert.deepEqual(errors,[]);
      console.log('DESKTOP_MANUAL',JSON.stringify({
        width,height,aim,keyboard:keyboard.casts,mouse:mouse.casts,errors }));
      return;
    }

    const initial = await at(button('stick'));
    assert.ok(!await page.locator('#qaBug').isVisible());
    await tap(button('pause'));
    await advance(2);
    if (meta.flavor !== 'qa') assert.equal(await page.locator('#qaBug,#qaRecorder').count(),0);
    await tap('#touch-settings summary');
    await tap('#touch-settings button:first-child');
    const stick = '.touch-designer-field [data-touch-id=stick]';
    assert.equal(await page.locator('.touch-designer-field').getAttribute('data-mode'),'stick');
    assert.deepEqual(await at(stick),initial);
    const anchor = {x:136,y:Math.round(height*.65),id:1};
    await touch('touchStart',initial);
    await touch('touchMove',anchor);
    await touch('touchEnd');
    const saved = () => page.evaluate(k => JSON.parse(localStorage.getItem(k)).positions.stick,layoutKey);
    const stored = await saved();
    assert.deepEqual(await at(stick),anchor);
    // Let the drag finish before a distinct, normally timed thumb tap on Done.
    await advance(2);
    await page.waitForTimeout(100);
    const done = await at('.touch-designer header button');
    assert.ok(await page.evaluate(({x,y}) =>
      !!document.elementFromPoint(x,y)?.closest('.touch-designer header button'),done));
    await touch('touchStart',done);
    await advance(3);
    await page.waitForTimeout(50);
    await touch('touchEnd');
    await advance(2);
    await page.locator('.touch-designer').waitFor({state:'detached',timeout:3000});
    await tap('#hubResume');
    await advance(2);
    assert.ok(!await page.locator('#hubPauseLayer').isVisible(), 'resume leaves modal');
    await page.locator(button('stick')).waitFor({state:'visible',timeout:3000});
    assert.deepEqual(await at(button('stick')),anchor);
    await tap(button('cast'));
    await advance(2);
    assert.equal((await snap()).casts,0,'pause guard');
    await enter();
    assert.deepEqual(await at(button('stick')),anchor,'new document restores anchor');
    const outside = {x:Math.round(.285*width),y:Math.round(.56*height),id:1};
    const far = {...outside,x:outside.x+166};
    await touch('touchStart',outside);
    await touch('touchMove',far);
    const active = await snap();
    assert.equal(active.axis,1,JSON.stringify(active));
    assert.equal(active.zoom,1);
    const second = {...await at(button('cast')),id:2};
    await touch('touchStart',far,second);
    await touch('touchEnd',second);
    const two = await snap();
    assert.equal(two.axis,1);
    assert.ok(two.queued && !two.holding);
    await touch('touchEnd',far);
    assert.equal((await snap()).axis,0);
    assert.deepEqual(await at(button('stick')),anchor);
    await advance(20);
    assert.equal((await snap()).casts,1);
    await touch('touchStart',anchor);
    await touch('touchMove',{...anchor,x:17});
    assert.equal((await snap()).axis,-1);
    await touch('touchCancel');
    assert.equal((await snap()).axis,0);
    assert.deepEqual(await saved(),stored);

    const enemy = await addEnemy();
    await tap(button('cast'));
    const tapState = await snap();
    assert.ok(Math.abs(tapState.angle-enemy.angle)<1e-6,JSON.stringify({enemy,tapState}));
    await advance(8);
    const hit = await snap();
    assert.ok(hit.hp<enemy.hp && hit.lastHit>=0,JSON.stringify({enemy,hit}));
    assert.equal(hit.casts,2);
    assert.ok(!hit.holding && !hit.queued);
    const aim = await at(button('cast'));
    await touch('touchStart',aim);
    await touch('touchMove',{...aim,x:aim.x-32,y:aim.y+32});
    const drag = await snap();
    assert.ok(drag.holding && Math.abs(drag.angle-3*Math.PI/4)<.02,JSON.stringify(drag));
    await touch('touchCancel');
    // A CDP acknowledgement can precede the page receiving the native pointercancel.
    await page.waitForFunction(() => {
      const w = window.__MININOITA__.wizard;
      return !w.casting && !w.fireTap;
    }, null, { polling: 20, timeout: 3000 });
    const afterCancel = await snap();
    // A real drag can land one shot before cancellation; cancellation must prevent every later shot.
    assert.ok(afterCancel.casts >= 2 && afterCancel.casts <= 3,JSON.stringify({drag,afterCancel}));
    await advance(14);
    assert.equal((await snap()).casts,afterCancel.casts);
    await touch('touchStart',anchor,second);
    await touch('touchMove',{...anchor,x:anchor.x+98},second);
    assert.equal((await snap()).axis,1);
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await touch('touchEnd');
    await page.clock.fastForward(220);
    const cleared = await snap();
    assert.ok(!cleared.holding && !cleared.queued && !cleared.axis && cleared.casts===afterCancel.casts);
    if (meta.flavor === 'qa') {
      await tap(button('pause'));
      await advance(2);
      await tap('#hubPauseLayer #qaBug');
      await page.locator('#qaRecorder').waitFor({state:'visible',timeout:8000});
    }
    assert.deepEqual(errors,[]);
    console.log('TAP_STICK',JSON.stringify({ width,height,flavor:meta.flavor,initial,anchor,outside,
      pastRing:active.axis,releaseOther:two.axis,tapAngle:tapState.angle,hp:[enemy.hp,hit.hp],
      directHit:hit.lastHit,manualAngle:drag.angle,casts:hit.casts,blurReset:true,errors }));
  } finally { await context.close(); }
}

try {
  // Each emulated device gets its own touch recognizer, not just a fresh storage context.
  for (const [width,height] of [[844,390],[915,412],[1280,720]]) {
    const browser = await chromium.launch({ executablePath:tools.audioBrowser(chromium),
      args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
    try { await check(browser,width,height); }
    finally { await browser.close(); }
  }
} finally {
  await new Promise(done => server.httpServer.close(done));
}
