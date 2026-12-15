// Live Chromium input + viewport checks; this is browser emulation, not an installed handset.
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { preview } from 'vite';
import { chromium } from 'playwright-core';
import tools from './audio-browser.cjs';

const server = await preview({
  build: { outDir: process.env.UI_DIST || 'dist' },
  preview: { host: '127.0.0.1', port: 0 },
});
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({
  executablePath: tools.audioBrowser(chromium),
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const profiles = [[1280,720,false],[844,390,true],[915,412,true],[390,844,true]]
  .filter(([w,h]) => !process.env.UI_PROFILE || `${w}x${h}`===process.env.UI_PROFILE);
assert.ok(profiles.length, 'Unknown UI_PROFILE: ' + process.env.UI_PROFILE);
const capsules = '#mobileDepthCue,#onboarding,#discoveryToast';
const ghostActions = new Set(['stick','cast','jump','dash','downslam','kick']);
const overlap = (a,b) => a.left < b.right-.5 && b.left < a.right-.5 && a.top < b.bottom-.5 && b.top < a.bottom-.5;
const fits = (r,w,h) => r.width > 0 && r.height > 0 && r.left >= -.6 && r.top >= -.6 &&
  r.right <= w+.6 && r.bottom <= h+.6;

function clearCentre(stage, controls) {
  const cx = (stage.left+stage.right)/2, cy = (stage.top+stage.bottom)/2;
  const sides = controls.flatMap(o => [o.left,o.right])
    .filter(x => stage.left < x && x < stage.right);
  let best = 0;
  for (const left of [stage.left,...sides.filter(x=>x<=cx)]) {
    for (const right of [stage.right,...sides.filter(x=>x>=cx)]) {
      let top=stage.top, bottom=stage.bottom;
      for (const o of controls) {
        if (o.right <= left+.01 || o.left >= right-.01) continue;
        if (o.top <= cy && o.bottom >= cy) { top = bottom; break; }
        if (o.bottom < cy) top = Math.max(top,o.bottom);
        else bottom = Math.min(bottom,o.top);
      }
      best = Math.max(best,(right-left) * Math.max(0,bottom-top));
    }
  }
  return best/(stage.width*stage.height);
}
async function uiRead(page, selector) {
  return page.locator(selector).evaluateAll(nodes => nodes.filter(n=>n.getClientRects().length).map(n=>{
    const r=n.getBoundingClientRect(), s=getComputedStyle(n);
    return { ...r.toJSON(), name:n.dataset.touchId ?? n.id, text:n.textContent,
      font:parseFloat(s.fontSize), opacity:Number(s.opacity), bg:s.backgroundColor, pointer:s.pointerEvents,
      scrollW:n.scrollWidth, clientW:n.clientWidth, layer:n instanceof HTMLElement };
  }));
}
async function heading(page, popup) {
  const [rect] = await uiRead(page,popup);
  const size = page.viewportSize();
  assert.ok(rect && fits(rect,size.width,size.height), JSON.stringify({popup,rect}));
  const heads = await uiRead(page,popup+' :is(h2,strong)');
  assert.ok(heads.some(q=>q.font>=16));
  for(const q of await uiRead(page,popup+' :is(small,textarea)')) {
    assert.ok(q.layer && q.font>=13, JSON.stringify(q));
  }
  assert.ok(rect.scrollW <= rect.clientW + 2, JSON.stringify({popup,rect}));
  return { height:Math.round(rect.height), width:Math.round(rect.width), font:heads[0].font, glass:rect.bg };
}
const results = [];
try {
  for (const [width,height,mobile] of profiles) {
    const context = await browser.newContext({
      viewport:{width,height}, hasTouch:mobile, isMobile:mobile, deviceScaleFactor:mobile?3:1,
    });
    const page = await context.newPage();
    page.setDefaultTimeout(30000);
    const errors=[];
    page.on('pageerror', e=>errors.push(e.message));
    const press = selector => mobile ? page.locator(selector).tap() : page.locator(selector).click();
    try {
      const compact = mobile && width > height;
      await page.addInitScript(() => localStorage.setItem('cinder.onboarding.v1','done'));
      await page.goto(url+'?skipBench=1'+(mobile?'&native=android&touch=1':''));
      await page.waitForFunction(()=>!!window.__GAME_API__);
      await page.evaluate(async ()=>{
        const a=window.__GAME_API__;
        await a.startRoguelike('AUDIT-PLAIN',{biomeId:'CORROSIVE',chooseKit:true});
      });
      const loadout = await heading(page,'#runKitPicker');
      await press('#runKitPicker [data-starter-kit=oil]');
      await page.waitForFunction(()=>document.querySelector('#wizardHUD')?.getClientRects().length);
      if (mobile) await page.waitForFunction(()=>document.querySelector('#touch-controls')?.dataset.mode==='play');
      const [stage] = await uiRead(page,'#world');
      const panels = await uiRead(page,'#wizardHUD,#tacticalMapDock');
      const keys = await uiRead(page,'#touch-controls [data-touch-id]');
      const dock = await uiRead(page,'#riggingDock button');
      assert.ok(panels.length===2 && panels.every(p=>fits(p,width,height)),JSON.stringify(panels));
      assert.ok(!overlap(panels[0],panels[1]),JSON.stringify(panels));
      if (compact) {
        for (const id of ['stick','cast','jump','dash','interact','pause','wand1'])
          assert.ok(keys.some(k=>k.name===id), 'Missing ' + id + ': ' + JSON.stringify(keys));
        assert.ok(keys.length+dock.length<=9,JSON.stringify({keys,dock}));
        assert.ok(keys.every(k=>k.name!=='downslam' && k.name!=='kick' && k.name!=='wand2'),JSON.stringify(keys));
        assert.ok(await page.locator('#riggingDock [data-rig=reload]').isVisible(),'boxed payload switch missing');
      } else assert.ok(mobile ? keys.length>=8 : keys.length===0,JSON.stringify(keys));
      for (const b of keys) {
        assert.ok(fits(b,width,height),JSON.stringify(b));
        if (!compact || ghostActions.has(b.name)) assert.ok(b.opacity<=.4,JSON.stringify(b));
        assert.ok(panels.every(p=>!overlap(b,p)),JSON.stringify({b,panels}));
      }
      const free = clearCentre(stage,[...keys,...(mobile?dock:[])]);
      assert.ok(!mobile || free >= .70, JSON.stringify({free,stage,keys,dock}));
      const readouts = await uiRead(page,'#wizardHUD output,#floorLabel,#runTally,#riggingDock button,' +
        '#mobileGold,#mobileDepthCue,#mobileFieldHint,[data-touch-id=wand1],[data-touch-id=wand2],' +
        '[data-touch-id=interact][data-field]:not([data-field=""])');
      assert.ok(readouts.length>=6 && readouts.every(v=>v.layer && v.font>=13 && v.scrollW<=v.clientW+2),
        JSON.stringify(readouts));

      let held = null;
      if (mobile) {
        const cdp = await context.newCDPSession(page);
        const target = keys.find(k=>k.name==='stick');
        const point = { x:target.left+target.width/2, y:target.top+target.height/2, id:12 };
        await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
        await page.waitForFunction(()=>Number(getComputedStyle(document.querySelector('[data-touch-id=stick]')).opacity)
          >= .75);
        held = (await uiRead(page,'#touch-controls [data-touch-id=stick]'))[0].opacity;
        assert.ok(held>=.75&&held<=.8);
        await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      }

      if (compact) {
        assert.ok((await uiRead(page,capsules)).length <= 1,'depth and tutorial capsules must never stack');
        await page.locator('#mobileDepthCue').waitFor({state:'hidden'});
        const suppressed = await page.evaluate(()=>{
          const {sim,wizard}=window.__MININOITA__;
          const world=sim.world, p=wizard.player;
          const cell=Math.floor(p.y+6)*world.width+Math.floor(p.x+4);
          const depth=document.querySelector('#mobileDepthCue');
          // Recreate the timed entry lane occupancy in one event loop turn, not by sleeping through frames.
          depth.hidden=false;
          try {
            for(let i=0;i<3;i++)world.observations.event('glassSolidified',cell+i);
            return {hidden:document.querySelector('#discoveryToast').hidden,
              saved:!!window.__GAME_API__.getCompendium().unlocked.T11};
          } finally { depth.hidden=true; }
        });
        assert.deepEqual(suppressed,{hidden:true,saved:true});
      }
      // Inject known local observation rows to isolate notice rendering from random map chemistry.
      const notice = await page.evaluate(()=>{
        const {sim,wizard}=window.__MININOITA__;
        const w=sim.world, p=wizard.player;
        const cell=Math.floor(p.y+5)*w.width+Math.floor(p.x+4);
        const capsule=document.querySelector('#discoveryToast');
        w.observations.event('quench',cell);
        w.observations.event('quench',cell+1);
        const sparseBefore=capsule.hidden;
        w.observations.event('quench',cell+2);
        const first=capsule.textContent;
        for(let i=0;i<3;i++)w.observations.event('condensation',cell+w.width+i);
        const silentUnlock=!!window.__GAME_API__.getCompendium().unlocked.T09;
        return {sparseBefore,first,after:capsule.textContent,silentUnlock,
          unread:document.querySelectorAll('[data-open-compendium][data-unread]').length>0};
      });
      assert.deepEqual(notice, {sparseBefore:true,first:'急冷黑曜石',after:'急冷黑曜石',silentUnlock:true,unread:true});
      const [toast] = await uiRead(page,'#discoveryToast:not([hidden])');
      assert.ok(toast && toast.height<=28 && toast.font>=13 && toast.layer && fits(toast,width,height),JSON.stringify(toast));
      assert.equal(toast.pointer,'none');
      assert.ok(panels.every(p=>!overlap(toast,p)),JSON.stringify({toast,panels}));
      if (compact) {
        assert.equal((await uiRead(page,capsules)).length,1,'exactly one top capsule while discovery is visible');
        const contextual = page.locator('#touch-controls [data-touch-id=interact]');
        await contextual.waitFor({state:'visible'});
        const r = await contextual.boundingBox();
        await page.touchscreen.tap(r.x+r.width/2,r.y+r.height/2);
      } else await press('#riggingDock [data-rig=bench]');
      const bench = await heading(page,'#rigging-bench');
      await press('#rigging-bench [data-rig-action=close]');
      await page.waitForFunction(()=>!document.querySelector('#rigging-bench').open);
      if (mobile) {
        const pause = page.locator('#touch-controls [data-touch-id=pause]');
        await pause.waitFor({state:'visible'});
        const r = await pause.boundingBox();
        await page.touchscreen.tap(r.x+r.width/2,r.y+r.height/2);
      } else await press('#hubPause');
      await page.locator('#hubPauseLayer').waitFor({state:'visible'});
      await press('#touch-settings summary');
      const slider = page.locator('#touch-opacity');
      assert.equal(await slider.getAttribute('min'),'0.2');
      assert.equal(await slider.getAttribute('max'),'0.8');
      await slider.focus();
      await page.keyboard.press('End');
      assert.equal(await slider.inputValue(),'0.8');
      const volume = await page.evaluate(()=>JSON.parse(localStorage.getItem('mininoita_touch_layout_v2')).opacity);
      assert.equal(volume,.8);
      let appliedOpacity = null, reducedOpacity = null;
      if (mobile) {
        await press('#hubResume');
        const cast = page.locator('#touch-controls [data-touch-id=cast]');
        await cast.waitFor({state:'visible'});
        appliedOpacity = await cast.evaluate(n=>Number(getComputedStyle(n).opacity));
        assert.ok(Math.abs(appliedOpacity-(compact ? .30 : .80))<.015,JSON.stringify({volume,appliedOpacity}));
        if (compact) {
          const pause = await page.locator('#touch-controls [data-touch-id=pause]').boundingBox();
          await page.touchscreen.tap(pause.x+pause.width/2,pause.y+pause.height/2);
          // The pause layer opens synchronously, but the touch root only hides on the next game frame.
          await page.waitForFunction(()=>document.querySelector('#touch-controls')?.dataset.mode==='off');
          await slider.waitFor({state:'visible'});
          await slider.focus();
          await page.keyboard.press('Home');
          assert.equal(await slider.inputValue(),'0.2');
          const controlRoot = page.locator('#touch-controls');
          assert.deepEqual(await controlRoot.evaluate(n => ({
            mode: n.dataset.mode,
            width: n.clientWidth,
            saved: JSON.parse(localStorage.getItem('mininoita_touch_layout_v2')).opacity,
            inline: Number(n.style.getPropertyValue('--touch-opacity')),
          })), { mode: 'off', width: 0, saved: .2, inline: .2 });
          await press('#hubResume');
          await cast.waitFor({state:'visible'});
          await page.waitForFunction(() => {
            const button = document.querySelector('#touch-controls[data-mode=play] [data-touch-id=cast]');
            return button && Math.abs(Number(getComputedStyle(button).opacity) - .2) < .015;
          }, null, { timeout: 3000 });
          reducedOpacity = await cast.evaluate(n=>Number(getComputedStyle(n).opacity));
          assert.ok(Math.abs(reducedOpacity-.20)<.015,JSON.stringify({reducedOpacity}));
        }
      }
      assert.deepEqual(errors,[]);
      const result={width,height,mobile,clearCentre:Number(free.toFixed(3)),idle:keys[0]?.opacity,held,
        modal:{loadout,bench},toast:{height:toast.height,font:toast.font,...notice},
        settingsOpacity:volume,appliedOpacity,reducedOpacity,errors};
      results.push(result);
      console.log(JSON.stringify(result));
    } finally { await context.close(); }
  }
  if (process.argv[2]) await writeFile(process.argv[2],JSON.stringify({browser:browser.version(),results},null,2)+'\n');
} finally { await browser.close(); await server.close(); }
