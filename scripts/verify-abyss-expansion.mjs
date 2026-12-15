// Assisted depth routing through the production bundle. No actor, clock or renderer replacement.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import tools from './audio-browser.cjs';
const out=process.env.ABYSS_REPORT_DIR || 'artifacts/abyss';
await mkdir(out,{recursive:true});
const server=await preview({preview:{host:'127.0.0.1',port:0,open:false}});
const errors=[], results=[], performanceSamples=[], playSamples=[];
let browser;
try {
  browser=await chromium.launch({executablePath:tools.audioBrowser(chromium),
    args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  for(const [width,height] of [[1280,720],[844,390],[915,412]]) {
    const mobile=width<1000;
    const page=await browser.newPage({viewport:{width,height},isMobile:mobile,hasTouch:mobile,
      deviceScaleFactor:mobile?2:1});
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
    await page.addInitScript(()=>localStorage.setItem('cinder.onboarding.v1','done'));
    const lang=width===915?'en':'zh-CN';
    await page.goto(server.resolvedUrls.local[0]+'?skipBench=1&lang='+lang);
    await page.waitForFunction(()=>!!window.__GAME_API__,null,{timeout:45000});
    await page.waitForTimeout(700);
    const before=await page.evaluate(()=>{
      const a=window.__GAME_API__,s=a.jumpToDepth(7);
      if(s.boss?.variantId!=='pascal_hydro_titan') throw Error('wrong boss');
      document.addEventListener('cinder:cast-entry',()=>window.protection=performance.now());
      return s.ticks;
    });
    await page.waitForTimeout(950);
    await page.keyboard.press('Space');
    const result=await page.evaluate(()=>{
      const root=document.querySelector('#storyScene'),box=root.querySelector('section');
      const rect=n=>n.getBoundingClientRect();
      const r=rect(box),p=root.querySelector('p'),canvas=root.querySelector('canvas');
      const face=canvas.getContext('2d').getImageData(0,0,192,192);
      const overlap=(a,b)=>Math.min(a.right,b.right)>Math.max(a.left,b.left) &&
        Math.min(a.bottom,b.bottom)>Math.max(a.top,b.top);
      const collision=[rect(canvas),rect(p),rect(root.querySelector('button')),rect(root.querySelector('header')),
        rect(box.querySelector('small'))].some((a,i,all)=>all.slice(i+1).some(b=>overlap(a,b)));
      const d=window.__MININOITA__.dungeon,view=window.__GAME_API__.getState().viewport;
      const actor=rect(document.getElementById('actors'));
      const y=actor.y+(d.boss.snapshot().y-view.y+34)*actor.height/view.height;
      const gear=document.getElementById('gearComparison');
      const clean=(!gear || gear.hidden || getComputedStyle(gear).visibility==='hidden') && y<r.top;
      return {boxHeight:r.height,clean,ratio:r.height/innerHeight,font:parseFloat(getComputedStyle(p).fontSize),
        overflow:Math.max(0,root.scrollWidth-innerWidth,box.scrollWidth-box.clientWidth,
          box.scrollHeight-box.clientHeight,rect(p).bottom-r.bottom),collision,
        drawn:face.data.some((n,i)=>i%4===3 && n>0),text:p.textContent,ticks:window.__GAME_API__.stepTicks(3).ticks};
    });
    await page.screenshot({path:out+'/pascal-'+width+'x'+height+'.png'});
    results.push({width,height,lang,...result});console.log(results.at(-1));
    assert.equal(result.ticks,before);
    assert.ok(result.text && result.drawn && result.clean && !result.collision);
    assert.ok(result.ratio<=.28 && result.font>=13 && result.overflow<=1);
    if(mobile) await page.locator('#skipStory').tap();else await page.locator('#skipStory').click();
    assert.ok(await page.evaluate(()=>!document.querySelector('#storyScene') && window.protection>0));
    await page.evaluate(()=>{
      const a=window.__GAME_API__;a.setPaused(true);a.stepTicks(2);
      if(a.getState().ticks<2) throw Error('game did not resume');
      a.jumpToDepth(7);
      if(document.querySelector('#storyScene')) throw Error('watched boss repeated');
    });
    if(width===844){
      await page.evaluate(()=>{
        window.tasks=[];
        new PerformanceObserver(list=>window.tasks.push(...list.getEntries().map(e=>[e.startTime,e.duration])))
          .observe({entryTypes:['longtask']});
      });
      for(const [depth,biome] of [[7,'superconducting_vacuum_well'],[8,'pressurized_brine_trench'],
        [9,'vitrified_cinder_kiln'],[7],[8],[11]]){
        await page.waitForTimeout(160);
        const timing=await page.evaluate(([n,id])=>{
          const a=window.__GAME_API__,start=performance.now();
          const state=a.jumpToDepth(n,id,[]);
          const elapsed=performance.now()-start;
          const d=window.__MININOITA__.dungeon;
          if(id && d.tower.native?.id!==id || !id && !state.boss) throw Error('depth route mismatch');
          return {start,elapsed,depth:n,layout:d.tower.native?.id??d.tower.arena,events:d.run.expedition.events.length};
        },[depth,biome]);
        await page.waitForTimeout(260);
        const sample=await page.evaluate(({start,elapsed})=>{
          const t=window.tasks.filter(([s,d])=>s+d>=start && s<=start+elapsed).map(([,d])=>d);
          const a=window.__GAME_API__;
          document.querySelector('#skipStory')?.click();a.setPaused(true);
          return Math.max(elapsed,...t);
        },timing);
        performanceSamples.push({...timing,block:sample});console.log(performanceSamples.at(-1));
        if(biome) {
          assert.ok(timing.events>=1 && timing.events<=2);
          // Real frames in an enemy room, with an assisted approach to avoid lengthy traversal.
          const play=await page.evaluate(async()=>{
            const a=window.__GAME_API__,d=window.__MININOITA__.dungeon,p=d.wizard.player;
            const q=d.tower.native.zones[0],now=()=>performance.now();
            p.reset(q.x-86,q.y-14);d.camera.snap(d.sim.world,p.x,p.y);d.updateWindow();
            a.setPaused(false);
            const frames=[],start=now(),initial=d.sim.ticks;
            let prev=start,shots=0;
            while(now()-start<2500 && !p.dead) {
              await new Promise(requestAnimationFrame);
              const t=now();frames.push(t-prev);prev=t;
              if(frames.length%8===1 && a.castSpellAtWorld(q.x+52,q.y-12)) shots++;
            }
            a.setPaused(true);
            frames.sort((x,y)=>x-y);
            return {depth:d.run.floor,frames:frames.length,elapsed:now()-start,ticks:d.sim.ticks-initial,
              p95:frames[Math.floor(frames.length*.95)],shots,fps:frames.length*1000/(prev-start)};
          });
          playSamples.push(play);console.log(play);
          assert.ok(play.ticks>0);
        }
      }
    }
    await page.close();
  }
  await writeFile(out+'/abyss-browser.json',JSON.stringify({browser:browser.version(),results,performanceSamples,playSamples,errors},null,2));
  assert.deepEqual(errors,[]);
  assert.ok(performanceSamples.every(q=>q.block<500),'entry task exceeded 500ms');
} finally {
  await browser?.close();
  await server.close();
}
