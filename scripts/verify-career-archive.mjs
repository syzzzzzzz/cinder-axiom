import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { audioBrowser } from './audio-browser.cjs';

const server=await preview({build:{outDir:process.env.FLOW_DIST||'dist'},
  preview:{host:'127.0.0.1',port:0,open:false}});
let browser;
try {
  browser=await chromium.launch({executablePath:audioBrowser(chromium),
    args:['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  let baseline;
  for(const [width,height] of [[1280,720],[844,390],[915,412]]) {
    const touch=width<1000, page=await browser.newPage({viewport:{width,height},hasTouch:touch,isMobile:touch});
    page.setDefaultTimeout(45000);
    const errors=[];
    page.on('crash',()=>console.error('Chromium target crashed',width,height));
    page.on('pageerror',e=>errors.push(e.message));
    const now=new Date('2026-12-15T07:55:00Z');
    await page.clock.install({time:now});
    await page.clock.pauseAt(new Date(+now+1000));
    const press=async locator=>{
      await locator.waitFor({state:'visible'});
      const b=await locator.boundingBox();
      assert.ok(b?.width && b.height);
      const x=b.x+b.width/2,y=b.y+b.height/2;
      if(touch) await page.touchscreen.tap(x,y);
      else await page.mouse.click(x,y);
    };
    // Existing saves that unlock daily already passed introductory tutorial; model a returning player.
    await page.addInitScript(()=>localStorage.setItem('cinder.onboarding.v1','done'));
    await page.goto(server.resolvedUrls.local[0]+'?skipBench=1'+(touch?'&native=android&touch=1':''));
    await page.waitForFunction(()=>!!window.__GAME_API__,null,{polling:120});
    assert.equal(await page.locator('.hub-entry-primary:visible').count(),1);
    assert.ok(await page.locator('#modeHub').evaluate(q=>q.scrollHeight<=q.clientHeight));
    await press(page.locator('#hubArchive'));
    const modal=page.locator('#careerArchive'),tabs=modal.locator('nav button');
    assert.equal(await modal.locator('#startDaily').count(),0);
    const clean=async()=>{
      const result=await modal.evaluate(d=>{
        const b=d.getBoundingClientRect(), els=[...d.querySelectorAll('header button,nav button')];
        const rs=els.map(e=>e.getBoundingClientRect());
        return b.left>=0 && b.top>=0 && b.right<=innerWidth && b.bottom<=innerHeight &&
          d.scrollWidth<=d.clientWidth && d.scrollHeight<=d.clientHeight &&
          rs.every((a,i)=>rs.every((b,j)=>i===j || a.bottom<=b.top || b.bottom<=a.top ||
            a.right<=b.left || b.right<=a.left));
      });
      assert.equal(result,true);
    };
    assert.equal(await tabs.count(),4);
    for(let i=0;i<4;i++) { await press(tabs.nth(i)); await clean(); }
    await press(modal.locator('header button'));
    // Migrate two distinct legacy profiles; the official challenge must ignore all stored unlocks when seeding.
    await page.evaluate(width=>{
      localStorage.setItem('mininoita.records.v1','{"cleanWins":1}');
      if(width!==844) localStorage.setItem('cinder-axiom.parts.v1',
        '{"known":["rail","prism","mortar","pulse","drill","flux","brine"]}');
      window.__archiveGuard=0;
      document.addEventListener('cinder:cast-entry',()=>window.__archiveGuard++);
    },width);
    await press(page.locator('#hubArchive'));
    await press(modal.locator('#startDaily'));
        await page.waitForFunction(()=>window.__MININOITA__.dungeon.run.campaign?.daily &&
      window.__MININOITA__.dungeon.run.floor===1 && !document.querySelector('.floor-loading'),null,{polling:120});
    const state=await page.evaluate(()=>{
      const d=window.__MININOITA__.dungeon, run=d.run;
      const hash=(a)=>{
        let n=2166136261;
        for(const x of a)n=Math.imul(n^x,16777619);
        return n>>>0;
      };
      const api=window.__GAME_API__, daily=run.campaign.daily;
      const box={seed:run.seed,kit:daily.starterKit,mutation:run.mutatorIds,plan:daily.mutation,
        world:hash(d.sim.world.mat), rooms:d.layout.rooms?.length,
        spawn:d.layout.spawn, exit:d.layout.exit, board:d.tower?.chests?.map(c=>[c.x,c.y]),
        events:d.run.expedition?.events?.map(q=>[q.id,q.x,q.y]),loot:d.gear.items.map(q=>[q.kind,q.part||q.wand?.name||q.spell,q.x,q.y])};
      return {box,official:daily.official,guard:window.__archiveGuard,
        paint:api.paintWorldLine('WATER',1,1,6,6,1),depth:api.jumpToDepth(8).depth,
        debug:run.debugAssisted,sandbox:run.isSandboxed};
    });
    assert.equal(state.official,true); assert.equal(state.paint,false); assert.equal(state.depth,1);
    assert.equal(state.debug,false); assert.equal(state.sandbox,false); assert.ok(state.guard>=2);
    assert.ok(state.box.mutation.includes(state.box.plan));
    // Compare immutable seed, recipe and generated gear across host configurations.
    if (!baseline) baseline=state.box;
    else assert.deepEqual(state.box,baseline);
    const {world,...design}=state.box;
    let badge=false;
    if(width!==844){
      await page.evaluate(()=>window.__GAME_API__.setPaused(true));
      await page.clock.fastForward(200);
      await page.locator('#mobileDepthCue').waitFor({state:'hidden'});
      await page.clock.fastForward(400);
      badge=await page.locator('#achievementToast').evaluate(q=>{
        const r=q.getBoundingClientRect();
        const blockers=[...document.querySelectorAll('#wizardHUD,#tacticalMapDock')];
        if(q.hidden || !q.textContent.includes('军械收藏家') || r.height>32) return false;
        return blockers.every(b=>{
          if (!b.getClientRects().length) return true;
          const p=b.getBoundingClientRect();
          return p.left>=r.right || p.right<=r.left || p.top>=r.bottom || p.bottom<=r.top;
        });
      });
      if(!badge) console.error(await page.evaluate(()=>({
        state:document.body.dataset.mode, hidden:document.hidden,
        own:localStorage.getItem('cinder.badges.v1'), meta:localStorage.getItem('cinder.meta.v1'),
        layers:['achievementToast','wizardHUD','tacticalMapDock','mobileDepthCue','onboarding',
          'hubPauseLayer','discoveryToast'].map(id=>{
          const q=document.getElementById(id);
          return q?[id,q.hidden,q.textContent?.slice(0,48),q.getBoundingClientRect().toJSON()]:[id];
        }),
      })));
      assert.equal(badge,true);
    }
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({viewport:[width,height],cleanTabs:4,badge,daily:design,world,consoleErrors:errors.length}));
    await page.close();
  }
} finally {
  await browser?.close();
  await new Promise(resolve=>server.httpServer.close(resolve));
}
