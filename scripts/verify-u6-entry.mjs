// Verify using served production assets. Set FLOW_DIST to the APK's extracted assets/public.
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import tools from './audio-browser.cjs';
import { watchStorage } from './u6-storage-witness.mjs';
import { inspectCheckpoint, installCheckpoint } from './checkpoint-browser-store.mjs';

const dir = process.env.FLOW_DIST || 'dist';
const server = await preview({ build: { outDir: dir }, preview: { host: '127.0.0.1', port: 0, open: false } });
const browser = await chromium.launch({ executablePath: tools.audioBrowser(chromium),
  args: ['--no-sandbox', '--enable-webgl', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const path = server.resolvedUrls.local[0];
const rows = [], qa = process.env.U6_QA === '1';
const defaultSeed=process.env.U6_SEED, fault=process.env.U6_STORAGE_FAULT, observe=process.env.U6_WITNESS==='1';
const legacy=process.env.U6_LEGACY_BLOB==='1';
assert.ok(!fault||fault==='once'||fault==='always','Unknown injected storage fault');
try {
  for (const [width, height] of [[1280,720],[915,412],[844,390]]) {
    if (process.env.U6_VIEW && +process.env.U6_VIEW !== width) continue;
    const mobile = width < 1000, testSeed=process.env[`U6_SEED_${width}`]??defaultSeed;
    const log = (stage, data = {}) => console.log('U6_STAGE', JSON.stringify({viewport:[width,height],stage,...data}));
    log('loading menu');
    const ctx = await browser.newContext({viewport:{width,height}, isMobile:mobile, hasTouch:mobile,
      deviceScaleFactor:mobile ? 2 : 1});
    let page, cdp, opened=0;
    const errors = [];
    const open = async () => {
      page = await ctx.newPage();
      const n=opened++;
      await watchStorage(page,{seed:n===0?testSeed:undefined,fault:n===1?fault:undefined,observe});
      cdp = await ctx.newCDPSession(page);
      page.on('pageerror', e => {errors.push(e.message); console.error('PAGE_ERROR',e.message);});
      const start = new Date('2026-01-01T00:00:00Z');
      await page.clock.install({time:start});
      await page.clock.pauseAt(new Date(+start+2000));
      await page.goto(path + '?skipBench=1' + (mobile ? '&native=android&touch=1' : ''));
      const limit = Date.now()+45000;
      for (;;) {
        if (await page.evaluate(() => !!window.__GAME_API__)) break;
        if (Date.now() > limit) throw Error('The production bundle did not initialize');
        await page.waitForTimeout(85);
      }
    };
    await open();
    const menu = () => page.locator('#modeHub').evaluate(n => {
      const r = n.getBoundingClientRect();
      const visible = [...document.querySelectorAll('button,summary,a[href],input,select,[role=button]')]
        .filter(e => {
          const q=e.getBoundingClientRect();
          return q.width && q.height && q.x < innerWidth && q.y < innerHeight && q.right > 0 && q.bottom > 0 &&
            !e.closest('[inert]') && getComputedStyle(e).visibility !== 'hidden';
        });
      const controls = visible.map(e => e.id || e.textContent.trim());
      const rects = visible.map(e => e.getBoundingClientRect());
      const clear = rects.every((a,i) => a.left >= 0 && a.top >= 0 && a.right <= innerWidth && a.bottom <= innerHeight &&
        rects.every((b,j) => i===j || a.right<=b.left || b.right<=a.left || a.bottom<=b.top || b.bottom<=a.top));
      return { controls, clear, fits:r.right<=innerWidth&&r.bottom<=innerHeight&&n.scrollHeight<=n.clientHeight+1,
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
    async function live() {
      for (let n = 0; n < 100; n++) {
        if (await page.evaluate(() => document.body.dataset.mode==='ROGUELIKE' &&
          !document.querySelector('.floor-loading') && window.__MININOITA__.dungeon.run.state==='playing' && !document.querySelector('#runKitPicker').open)) return;
        await page.clock.fastForward(1);
        await page.waitForTimeout(65);
      }
      throw Error('User activation did not enter a playable Depth 1 run');
    }
    const state = () => page.evaluate(() => {
      const { wizard, dungeon:d }=window.__MININOITA__;
      return { floor:d.run.floor, cast:wizard.wands.casts, held:wizard.casting, queued:wizard.fireTap,
        paused:window.__GAME_API__.getState().paused, seed:d.run.seed };
    });
    const verifyQa = async visible => {
      if (!qa) return;
      const bug = page.locator('#qaBug');
      await bug.waitFor({state:'attached'});
      assert.equal(await bug.isVisible(),visible);
    };
    await verifyQa(false);
    const fresh = await menu();
    assert.equal(fresh.primary,1);
    assert.deepEqual(fresh.controls.sort(),['hubArchive','hubStart','hubUtility']);
    assert.ok(fresh.fits && fresh.clear,JSON.stringify(fresh));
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
    if(testSeed)assert.equal(seed,testSeed);
    await verifyQa(false);
    log('playing after one click', {seed});
    if(mobile) await click('#touch-controls [data-touch-id=pause]');
    else await page.keyboard.press('Escape');
    await page.locator('#hubPauseLayer').waitFor({state:'visible'});
    const saved = () => inspectCheckpoint(page);
    let committed;
    const timeout = Date.now()+45000;
    while (!(committed=await saved()) && Date.now()<timeout) {
      await page.clock.fastForward(85);await page.waitForTimeout(85);
    }
    assert.ok(committed?.bytes>=500,'The production autosave must really commit before closing the page');
    assert.equal(committed.format,'phs3-inline-v1');
    assert.equal(committed.chunks,Math.ceil(committed.bytes/32768));assert.ok(committed.maxChunkBytes<=32768);
    const {bytes,sha256}=committed;
    log('production autosave committed',committed);
    if(legacy){
      const original=await inspectCheckpoint(page,{packet:true});
      await installCheckpoint(page,original.packet,true);
      const old=await saved();assert.equal(old.format,'legacy-blob');assert.equal(old.sha256,sha256);
      log('historical Blob recreated from real checkpoint',old);
    }
    await page.close();
    await open();
    assert.equal((await saved()).sha256,sha256,'Every committed byte persists across document closure');
    if(fault==='always'){
      await page.waitForFunction(()=>document.querySelector('#hubSaveStatus').dataset.saveState==='error');
      assert.equal(await page.locator('#hubContinue').isVisible(),false);
      const error=await page.locator('#hubSaveStatus').evaluate(n=>n.dataset.saveError);
      assert.match(error,/AbortError|NotReadableError/);
      assert.equal(await page.evaluate(()=>window.__u6InjectedReads),2,'Exactly one retry');
      assert.equal((await saved()).sha256,sha256,'Unrecoverable read must retain every committed byte');
      log('injected permanent read fault retained checkpoint',{bytes,error});
      await page.close();await open(); // A normal new document must recover the very same old slot.
    }
    await page.locator('#hubContinue').waitFor({state:'visible',timeout:45000}).catch(async error => {
      const status = await page.locator('#hubSaveStatus').evaluate(n => ({text:n.textContent,...n.dataset}));
      throw Error(JSON.stringify({status,errors}),{cause:error});
    });
    if(fault==='once')assert.equal(await page.evaluate(()=>window.__u6InjectedReads),1,'Injected read fault exercised');
    log('saved run validated in fresh document',{fault});
    await verifyQa(false);
    const returning = await menu();
    assert.equal(returning.primary,2);
    assert.deepEqual(returning.controls.sort(),['hubArchive','hubContinue','hubStart','hubUtility']);
    assert.ok(returning.fits && returning.clear,JSON.stringify(returning));
    await click('#hubContinue');
    await live();
    assert.equal(await guard(),seed);
    log('cold resume playing', {seed});
    if(legacy){
      // A genuine old Blob was just cold-restored. Abort the next real writer after a chunk put has succeeded.
      await page.evaluate(()=>{
        const put=IDBObjectStore.prototype.put;
        IDBObjectStore.prototype.put=function(v,k){
          const req=put.call(this,v,k);
          if(this.name==='checkpoints'&&k==='current:chunk:0')req.addEventListener('success',()=>{
            IDBObjectStore.prototype.put=put;window.__u6WriterAborted=true;this.transaction.abort();
          });
          return req;
        };
      });
      const pause=()=>mobile?click('#touch-controls [data-touch-id=pause]'):page.keyboard.press('Escape');
      async function waitSave(state){
        const end=Date.now()+45000;
        while(await page.locator('#pauseCheckpointStatus').getAttribute('data-save-state')!==state && Date.now()<end){
          await page.clock.fastForward(85);await page.waitForTimeout(85);
        }
        assert.equal(await page.locator('#pauseCheckpointStatus').getAttribute('data-save-state'),state);
      }
      await pause();await waitSave('failed');assert.ok(await page.evaluate(()=>window.__u6WriterAborted));
      const retained=await saved();assert.equal(retained.format,'legacy-blob');assert.equal(retained.sha256,sha256);
      log('injected writer abort retained legacy checkpoint',retained);
      await click('#hubResume');await page.clock.fastForward(17);await pause();await waitSave('saved');
      const migrated=await saved();assert.equal(migrated.format,'phs3-inline-v1');assert.ok(migrated.maxChunkBytes<=32768);
      log('real resumed legacy run saved as inline chunks',migrated);
      await page.close();await open();assert.equal((await saved()).sha256,migrated.sha256);
      await click('#hubContinue');await live();assert.equal(await guard(),seed);
      log('migrated inline checkpoint cold resumed',{seed,sha256:migrated.sha256});
    }
    await page.close(); // Custom entry is a separate startup case, not a pause-menu navigation test.
    await open();
    await click('#hubUtility');
    const customButton = '#hubRun button[type=submit]';
    await page.locator(customButton).evaluate(n => n.scrollIntoView({block:'center',behavior:'instant'}));
    await click(customButton);
    const picker = await page.locator('#runKitPicker').evaluate(n=>({
      cards:[...n.querySelectorAll('[data-starter-kit]')].filter(x=>x.getBoundingClientRect().width>0 &&
        !x.closest('details:not([open]),[hidden]')).length,
      scroll:n.scrollHeight>n.clientHeight+1,
      bottom:n.getBoundingClientRect().bottom,
    }));
    assert.equal(picker.cards,3); assert.equal(picker.scroll,false); assert.ok(picker.bottom<=height);
    assert.equal(await page.getByText('进入下一层',{exact:true}).filter({visible:true}).count(),0);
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
