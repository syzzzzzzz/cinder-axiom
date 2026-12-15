import { chromium } from 'playwright-core';
import { preview } from 'vite';
import tools from './audio-browser.cjs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const {WOOD,BURNING}=require('../.test-build/core/materials.js');
const a=require('node:assert/strict');
(async()=>{
  const server = await preview({ build: { outDir: process.env.HOTFIX_DIST || 'dist' },
    preview: { host: '127.0.0.1', port: 0 } });
  const browser=await chromium.launch({executablePath:tools.audioBrowser(chromium),args:[
    '--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  try{
    for(const [width,height] of [[844,390],[915,412]]){
      const page=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true});
      const cdp=await page.context().newCDPSession(page),errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      const initial=new Date('2026-01-01T00:00:00Z');
      await page.clock.install({time:initial});
      await page.clock.pauseAt(new Date(+initial+1000));
      await page.goto(server.resolvedUrls.local[0] + '?skipBench=1');
      await page.waitForFunction(()=>!!window.__GAME_API__);
      const advance=async n=>{for(let i=0;i<n;i++)await page.clock.fastForward(17);};
      const idxs=await page.evaluate(async WOOD=>{
        const api=window.__GAME_API__;
        api.setLightingBackend('legacy');
        await api.startRoguelike('GRAMMAR-BLIND-14',{biomeId:'MINES',starterKit:'oil'});
        const {sim,wizard}=window.__MININOITA__,p=wizard.player,w=sim.world;
        const yi=Math.round(p.y+p.height);
        const result=[];
        for(let x=Math.floor(p.x)-2;x<Math.ceil(p.x+p.width)+2;x++){
          w.set(x,yi,WOOD);
          result.push(yi*w.width+x);
        }
        api.setPaused(false);
        return result;
      },WOOD);
      await advance(3);
      const r=await page.locator('[data-touch-id=jump]').boundingBox();
      a.ok(r);
      const touch=(type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
      const pt={x:r.x+r.width/2,y:r.y+r.height/2,id:1};
      const snap=()=>page.evaluate(({idxs,WOOD,BURNING})=>{
        const {wizard:w,sim}=window.__MININOITA__,p=w.player;
        return {ticks:sim.ticks,y:p.y,vy:p.vy,stamina:p.stamina,jet:p.jetting,hot:p.hotJet,tap:w.input.thrustTap,
          grounded:p.grounded,embers:sim.particles.count,wood:idxs.every(i=>sim.world.mat[i]===WOOD),
          burning:idxs.some(i=>sim.world.flags[i]&BURNING),t:idxs.map(i=>sim.world.temp[i])};
      },{idxs,WOOD,BURNING});
      const before=await snap();
      a.ok(before.grounded&&before.wood&&!before.burning,JSON.stringify(before));
      await touch('touchStart',pt);await touch('touchEnd');
      const queued=await snap();
      a.ok(queued.tap,JSON.stringify(queued));
      await advance(1);
      const tap=await snap();
      a.ok(tap.y<before.y&&tap.vy<0&&!tap.jet&&!tap.hot&&!tap.burning&&!tap.tap,JSON.stringify(tap));
      a.equal(tap.stamina,before.stamina);a.equal(tap.embers,before.embers);
      await touch('touchStart',pt);
      await advance(10);
      const held=await snap();
      a.ok(held.jet&&!held.hot&&held.y<tap.y&&held.stamina<tap.stamina,JSON.stringify(held));
      a.ok(held.wood&&!held.burning,JSON.stringify(held));
      a.equal(held.embers,tap.embers);
      await touch('touchCancel');await advance(2);
      a.equal((await snap()).jet,false);
      a.deepEqual(errors,[]);
      console.log(JSON.stringify({width,height,before,tap,held,errors}));await page.close();
    }
  }finally{
    await browser.close();
    await new Promise(resolve => server.httpServer.close(resolve));
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
