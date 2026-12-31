// Assisted positioning ONLY for interaction and boss-transition verification. Physical route/landing
// are separately asserted by the actual navigator; this must not be reported as a natural traversal.
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import tools from './audio-browser.cjs';
const server=await preview({build:{outDir:process.env.FLOW_DIST||'dist'},preview:{host:'127.0.0.1',port:0}});
const browser=await chromium.launch({executablePath:tools.audioBrowser(chromium),
  args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const rows=[];
try{
  for(const [biome,width,height] of [['FLOODED',844,390],['FROZEN_VAULT',915,412]]){
    const ctx=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:2});
    const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
    try{
      await p.addInitScript(()=>localStorage.setItem('cinder.onboarding.v1','done'));
      const date=new Date('2026-01-01T00:00:00Z');await p.clock.install({time:date});
      await p.clock.pauseAt(new Date(+date+1000));
      await p.goto(server.resolvedUrls.local[0]+'?skipBench=1&native=android&touch=1');
      await p.waitForFunction(()=>!!window.__GAME_API__);
      await p.evaluate(async biome=>{
        const a=window.__GAME_API__;a.setLightingBackend('legacy');
        await a.startRoguelike('AUDIT-PLAIN',{biomeId:biome,chooseKit:false,large:true});
      },biome);
      for(let i=0;i<15;i++)await p.clock.fastForward(18);
      const detail=await p.evaluate(()=>{
        const d=window.__MININOITA__.dungeon,e=d.tower.escapeTrail,validation=d.tower.validation;
        return {biome:d.run.biomeId,escape:e,validation,normal:d.layout.exit};
      });
      assert.equal(detail.biome,biome);assert.ok(detail.escape,JSON.stringify(detail));
      assert.equal(detail.validation.alternateExitValid,true);assert.ok(detail.validation.criticalPathReachable);
      const placed=await p.evaluate(()=>{
        const d=window.__MININOITA__.dungeon,e=d.tower.escapeTrail.portal;
        d.wizard.player.reset(e.x+e.width/2-3,e.y+e.height-12);
        return {over:d.overExit,x:d.wizard.player.x,y:d.wizard.player.y};
      });
      assert.equal(placed.over,true);
      await p.evaluate(()=>window.__GAME_API__.stepTicks(2));
      await p.clock.fastForward(18);
      const cue=p.locator('#mobileDepthCue');if(await cue.count())await cue.evaluate(el=>el.getAnimations()[0]?.finish());
      const b=p.locator('#touch-controls [data-touch-id=interact]');
      await b.waitFor({state:'visible'});
      const hit=await b.evaluate(el=>{
        const r=el.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,text:el.textContent,
          hit:el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))};
      });
      assert.ok(hit.hit,JSON.stringify(hit));await p.touchscreen.tap(hit.x,hit.y);
      for(let i=0;i<6;i++)await p.clock.fastForward(18);
      const after=await p.evaluate(()=>({state:window.__MININOITA__.dungeon.run.state,
        floor:window.__MININOITA__.dungeon.run.floor}));
      assert.ok(['rest','shrine'].includes(after.state),JSON.stringify({after,hit}));
      assert.deepEqual(errors,[]);
      const row={biome,width,height,assisted:true,portal:detail.escape.portal,pathPoints:detail.escape.path.length,
        directMainlineAlsoReachable:true,placed,hit,after,errors};rows.push(row);console.log(JSON.stringify(row));
    }finally{await ctx.close();}
  }
  if(process.argv[2])await writeFile(process.argv[2],JSON.stringify({method:'assisted position, real CDP touch',rows},null,2));
}finally{await browser.close();await new Promise(r=>server.httpServer.close(r));}
