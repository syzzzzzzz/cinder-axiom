// Verify using served production assets. Set FLOW_DIST to the APK's extracted assets/public.
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import tools from './audio-browser.cjs';

const dir = process.env.FLOW_DIST || 'dist';
const server = await preview({ build: { outDir: dir }, preview: { host: '127.0.0.1', port: 0, open: false } });
const browser = await chromium.launch({ executablePath: tools.audioBrowser(chromium),
  args: ['--no-sandbox', '--enable-webgl', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const path = server.resolvedUrls.local[0];
const rows = [];
try {
  for (const [width, height] of [[1280,720],[915,412],[844,390]]) {
    if (process.env.U6_VIEW && +process.env.U6_VIEW !== width) continue;
    const mobile = width < 1000;
    const log = (stage, data = {}) => console.log('U6_STAGE', JSON.stringify({viewport:[width,height],stage,...data}));
    log('loading menu');
    const ctx = await browser.newContext({viewport:{width,height}, isMobile:mobile, hasTouch:mobile,
      deviceScaleFactor:mobile ? 2 : 1});
    const page = await ctx.newPage(), cdp = await ctx.newCDPSession(page), errors = [];
    page.on('pageerror', e => {errors.push(e.message); console.error('PAGE_ERROR',e.message);});
    const date = new Date('2026-01-01T00:00:00Z');
    await page.clock.install({time:date});
    const open = () => page.goto(path + '?skipBench=1' + (mobile ? '&native=android&touch=1' : ''));
    await open();
    await page.waitForFunction(() => !!window.__GAME_API__, null, {timeout:45000});
    await page.clock.pauseAt(await page.evaluate(() => Date.now()+1200));
    const menu = () => page.locator('#modeHub').evaluate(n => {
      const r = n.getBoundingClientRect();
      const controls = [...document.querySelectorAll('button,summary,a[href],input,select,[role=button]')]
        .filter(e => {
          const q=e.getBoundingClientRect();
          return q.width && q.height && q.x < innerWidth && q.y < innerHeight && q.right > 0 && q.bottom > 0 &&
            !e.closest('[inert]') && getComputedStyle(e).visibility !== 'hidden';
        }).map(e => e.id || e.textContent.trim());
      return { controls, fits:r.right<=innerWidth&&r.bottom<=innerHeight&&n.scrollHeight<=n.clientHeight+1,
        primary:n.querySelectorAll('.hub-entry-primary:not([hidden])').length };
    });
    const hit = async selector => {
      const n = page.locator(selector); await n.waitFor({state:'visible'});
      const b = await n.boundingBox();
      assert.ok(b&&b.width&&b.height,selector);
      return { x:b.x + b.width/2, y:b.y + b.height/2, id:1 };
    };
    const click = async selector => {
      const p = await hit(selector);
      if (mobile) await page.touchscreen.tap(p.x,p.y);
      else await page.mouse.click(p.x,p.y);
    };
    const moveCast = async () => {
      const p = await hit(mobile ? '#touch-controls [data-touch-id=cast]' : '#world');
      if (!mobile) {
        await page.mouse.move(p.x,p.y); await page.mouse.down(); return;
      }
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[p]});
      await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...p,x:p.x-35,y:p.y-14}]});
    };
    const release = () => mobile ? cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
      : page.mouse.up();
    const live = () => page.waitForFunction(() => document.body.dataset.mode==='ROGUELIKE' &&
      window.__MININOITA__.dungeon.run.state==='playing' && !document.querySelector('#runKitPicker').open);
    const state = () => page.evaluate(() => {
      const { wizard, dungeon:d }=window.__MININOITA__;
      return { floor:d.run.floor, cast:wizard.wands.casts, held:wizard.casting, queued:wizard.fireTap,
        paused:window.__GAME_API__.getState().paused, seed:d.run.seed };
    });
    const fresh = await menu();
    assert.equal(fresh.primary,1); assert.deepEqual(fresh.controls.sort(),['hubStart','hubUtility']);
    assert.ok(fresh.fits);
    async function guard() {
      const noCast = await state();
      assert.equal(noCast.floor,1); assert.equal(noCast.paused,false); assert.equal(noCast.held,false);
      await page.clock.fastForward(17);
      await moveCast();
      assert.deepEqual(await state(), noCast, 'Early gesture is consumed');
      await release();
      await page.clock.fastForward(180);
      await moveCast();
      assert.deepEqual(await state(), noCast, 'Guard still holds at 197ms');
      await release();
      await page.clock.fastForward(10);
      await moveCast();
      const accepted = await state();
      assert.equal(accepted.held,true,JSON.stringify(accepted));
      // Cancel the accepted gesture before stepping the world, leaving the save comparisons clean.
      await release();
      return noCast.seed;
    }
    await click('#hubStart'); await page.clock.fastForward(1); await live();
    const seed = await guard();
    log('playing after one click', {seed});
    if(mobile) await click('#touch-controls [data-touch-id=pause]');
    else await page.keyboard.press('Escape');
    await page.locator('#hubPauseLayer').waitFor({state:'visible'});
    await page.clock.resume();
    await page.waitForFunction(async () => new Promise(resolve => {
      const r = indexedDB.open('cinder-axiom-dungeon',1);
      r.onerror = () => resolve(false);
      r.onsuccess = () => {
        const db = r.result;
        if (!db.objectStoreNames.contains('checkpoints')) { db.close(); resolve(false); return; }
        const cb=db.transaction('checkpoints','readonly').objectStore('checkpoints').get('current');
        cb.onsuccess=()=>{db.close();resolve(cb.result instanceof Blob && cb.result.size>500);};
        cb.onerror=()=>{db.close();resolve(false);};
      };
    }), null, {timeout:25000});
    log('production autosave committed');
    await page.reload();
    await page.clock.resume();
    await page.waitForFunction(() => !!window.__GAME_API__, null, {timeout:45000});
    await page.locator('#hubContinue').waitFor({state:'visible',timeout:12000}).catch(async error => {
      const status = await page.locator('#hubSaveStatus').evaluate(n => ({text:n.textContent,...n.dataset}));
      throw Error(JSON.stringify({status,errors}),{cause:error});
    });
    log('saved run validated in fresh document');
    const returning = await menu();
    assert.equal(returning.primary,2); assert.deepEqual(returning.controls.sort(),['hubContinue','hubStart','hubUtility']);
    assert.ok(returning.fits);
    await page.clock.pauseAt(await page.evaluate(() => Date.now()+1200));
    await click('#hubContinue');
    for (let n=0;n<30 && await page.locator('body').getAttribute('data-mode')==='MENU';n++) {
      await page.clock.fastForward(1);
      await page.waitForTimeout(65);
    }
    await live();
    assert.equal(await guard(),seed);
    log('cold resume playing', {seed});
    await page.clock.resume();
    if(mobile) await click('#touch-controls [data-touch-id=pause]');
    else await page.keyboard.press('Escape');
    await click('#hubHome');
    await click('#hubUtility'); await click('#hubRun button[type=submit]');
    const picker = await page.locator('#runKitPicker').evaluate(n=>({
      cards:[...n.querySelectorAll('[data-starter-kit]')].filter(x=>x.getBoundingClientRect().width>0).length,
      scroll:n.scrollHeight>n.clientHeight+1,
      bottom:n.getBoundingClientRect().bottom,
    }));
    assert.equal(picker.cards,3); assert.equal(picker.scroll,false); assert.ok(picker.bottom<=height);
    assert.equal(await page.getByText('进入下一层',{exact:true}).filter({visible:true}).count(),0);
    await page.clock.pauseAt(await page.evaluate(() => Date.now()+1200));
    await click('[data-starter-kit=oil]');
    await page.clock.fastForward(1); await live();
    const customSeed = await guard();
    assert.ok(customSeed && customSeed !== seed, 'One custom-kit activation starts a separate playable run');
    assert.deepEqual(errors,[]);
    rows.push({viewport:[width,height],fresh,returning,picker,guardMs:200,seed,customSeed,errors});
    console.log('U6_ENTRY',JSON.stringify(rows.at(-1)));
    await ctx.close();
  }
  assert.ok(rows.length);
  if(process.argv[2]) await writeFile(process.argv[2], JSON.stringify(rows,null,2) + '\n');
} finally {
  await browser.close(); await new Promise(done=>server.httpServer.close(done));
}
