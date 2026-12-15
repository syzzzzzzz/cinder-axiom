// Production dist, real context/touch input; only test positioning and D6 jump are assisted.
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import tools from './audio-browser.cjs';
import { preview } from 'vite';

const out = resolve(process.env.SCREEN_DIR || 'artifacts/expedition');
await mkdir(out, {recursive: true});
const server = await preview({build:{outDir:process.env.FLOW_DIST || 'dist'}, preview:{host:'127.0.0.1',port:0}});
let browser;
const errors = [];
let peak;
try {
  browser = await chromium.launch({executablePath:tools.audioBrowser(chromium),
    args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  for (const [width,height] of [[844,390],[915,412]]) {
    const page = await browser.newPage({ viewport:{width,height}, isMobile:true, hasTouch:true, deviceScaleFactor:1 });
    page.setDefaultTimeout(120000);
    page.on('pageerror', e => { errors.push(e.message); console.error(e); });
    await page.addInitScript(() => localStorage.setItem('cinder.onboarding.v1','done'));
    await page.goto(server.resolvedUrls.local[0]+'?native=android&touch=1&skipBench=1');
    await page.waitForFunction(()=>!!window.__GAME_API__);
    await page.evaluate(()=>window.__GAME_API__.startRoguelike('AUDIT-PLAIN',{chooseKit:true}));
    await page.locator('#runKitPicker [data-starter-kit=oil]').tap();
    const pose = async what => page.evaluate(where=>{
      const d=window.__MININOITA__.dungeon, p=d.wizard.player;
      const q=where==='shop'?d.run.expedition.mountain.goods[0]:d.layout.exit;
      p.x=q.x+(where==='shop'?-3:3);
      p.y=q.y+(where==='shop'?-6:3);
      p.vx=p.vy=0;
      d.camera.snap(d.sim.world,p.x+3,p.y+6);
      d.updateWindow();
    },what);
    const wait = async () => {
      await page.waitForFunction(()=>document.querySelector('#touch-controls')?.dataset.mode==='play');
      await page.waitForFunction(()=>!!document.querySelector('#wizardHUD')?.getClientRects().length);
    };
    const snapshot = async name => {
      const report = await page.evaluate(()=>{
        const selector = '#wizardHUD,#tacticalMapDock,#mobileDepthCue,#onboarding,#discoveryToast,'+
          '#touch-controls [data-touch-id],#riggingDock button,#mobileFieldHint,'+
          '#wayfinder:not([data-onscreen=true]),.world-lettering span';
        const boxes=[...document.querySelectorAll(selector)].filter(n=>n.getClientRects().length)
          .map(n=>({name:n.id||n.dataset.touchId||n.dataset.rig||n.textContent, ...n.getBoundingClientRect().toJSON()}));
        const hits=[];
        for (const [i,a] of boxes.entries()) for (const b of boxes.slice(i+1)) {
          if (a.left<b.right && a.right>b.left && a.top<b.bottom && a.bottom>b.top) hits.push([a.name,b.name]);
        }
        const root=document.documentElement;
        return { hits, controls:boxes.map(q=>q.name),
          overflow:[root.scrollWidth-root.clientWidth,root.scrollHeight-root.clientHeight],
          hint:document.querySelector('[data-touch-id=interact]').textContent,
          capsuleHeight:boxes.find(q=>q.name==='mobileDepthCue')?.height ?? 0 };
      });
      console.log(JSON.stringify({width,height,name,...report}));
      await page.screenshot({path:resolve(out,name+'-'+width+'x'+height+'.png')});
      assert.deepEqual(report.hits,[]);
      assert.ok(report.capsuleHeight<=28);
      assert.ok(report.overflow.every(q=>q<=0));
      assert.ok(report.controls.includes('cast') && report.controls.includes('interact'));
      if (name==='shop') assert.equal(report.hint,'购买');
    };
    const portal = async()=>{
      await wait();
      await page.evaluate(()=>window.__GAME_API__.setPaused(true));
      await pose('portal');

      assert.ok(await page.evaluate(()=>window.__MININOITA__.dungeon.overExit));
      await page.keyboard.press('e');

      await page.waitForFunction(()=>window.__MININOITA__.dungeon.run.state==='rest',null,{timeout:15000});
    };
    console.log({width,stage:'kit chosen'});
    await portal();
    console.log({width,stage:'at exit'});
    const rest = await page.evaluate(()=>{
      const panel=document.querySelector('#dungeonRest');
      const controls = [...panel.querySelectorAll('h2, #depthPacts, #rewardGrid,#shrineRigging,#visitMountain,.buttons')]
        .map(e=>[e.id||e.className, Math.round(e.getBoundingClientRect().top),
          Math.round(e.getBoundingClientRect().bottom),e.hidden]);
      return {controls,height:panel.clientHeight,content:panel.scrollHeight};
    });
    console.log(JSON.stringify(rest));
    assert.ok(rest.content<=rest.height);
    assert.ok(rest.controls.every(q=>q[3] || q[1]>=0 && q[2]<=height));
    await page.screenshot({path:resolve(out,'shrine-'+width+'.png')});
    await page.locator('#visitMountain').tap();
    console.log(await page.evaluate(()=>{
      const d=window.__MININOITA__.dungeon;
      return {floor:d.run.floor,state:d.run.state,mountain:d.run.expedition.mountain?.active,
        mode:document.querySelector('#touch-controls')?.dataset.mode};
    }));
    await wait();
    await pose('shop');
    console.log({width,stage:'shop'});
    await page.waitForFunction(()=>document.querySelector('[data-touch-id=interact]')?.textContent==='购买');
    await snapshot('shop');
    if (width===844) {
      await portal();
      await page.evaluate(()=>window.__GAME_API__.jumpToDepth(6));
      await portal();
      console.log({width,stage:'D6 exit'});
      await page.locator('#rewardGrid button:not([disabled])').first().tap();
      await page.evaluate(()=>{
        if (!PerformanceObserver.supportedEntryTypes.includes('longtask')) throw Error('Missing Long Tasks API');
        const tasks=[], phases=[];
        const stages = new MutationObserver(() => {
          const current = document.querySelector('.floor-loading [role=status]')?.textContent ?? '';
          if (current !== phases.at(-1)?.[1]) phases.push([performance.now(),current]);
        });
        stages.observe(document.body,{childList:true,subtree:true});
        const observer = new PerformanceObserver(list=>{
          for(const e of list.getEntries()) tasks.push([e.startTime,e.duration]);
        });
        observer.observe({entryTypes:['longtask']});
        window.expAudit={tasks,observer,stages,phases};
        document.querySelector('#descendFloor').addEventListener('click',()=>{
          window.expAudit.start=performance.now();
          function tick() {
            if(window.__MININOITA__.dungeon.run.expedition.hybrid?.depth===7)
              requestAnimationFrame(()=>window.expAudit.end=performance.now());
            else requestAnimationFrame(tick);
          }
          requestAnimationFrame(tick);
        },{capture:true,once:true});
      });
      await page.locator('#descendFloor').tap();
      await page.waitForFunction(()=>window.expAudit.end);
      await wait();
      await snapshot('rift');
      await page.waitForTimeout(600);
      const data = await page.evaluate(()=>{
        const {start,end,tasks,observer,stages,phases}=window.expAudit;
        stages.disconnect();
        for(const e of observer.takeRecords()) tasks.push([e.startTime,e.duration]);
        observer.disconnect();
        const d=window.__MININOITA__.dungeon;
        const gl=document.querySelector('#world').getContext('webgl2');
        const ext=gl?.getExtension('WEBGL_debug_renderer_info');
        return {elapsedMs:end-start,depth:d.run.floor,vents:d.run.expedition.hybrid.vents.length,
          renderer:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'masked',
          phases: phases.map(([t,s])=>[Math.round(t-start),s]),
          tasks:tasks.filter(([t,n])=>t+n>start&&t<end).map(([t,n])=>[Math.round(t-start),n])};
      });
      assert.equal(data.depth,7);
      assert.ok(data.vents>0);
      const longestTaskMs=Math.max(0,...data.tasks.map(q=>q[1]));
      console.log(JSON.stringify({...data,longestTaskMs}));
      peak=longestTaskMs;
    }
    await page.close();
  }
  assert.deepEqual(errors,[]);
  assert.ok(peak<500,'D7 blocking task over budget: '+peak+' ms');
  console.log('PASS expedition: both landscapes clean, D7 timing within budget');
} finally {
  await browser?.close();
  await server.close();
}
