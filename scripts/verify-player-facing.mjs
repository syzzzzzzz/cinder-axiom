// Real production input and actor-canvas pixels, at the spawn workbench in actual Depth 1.
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import tools from './audio-browser.cjs';
import { waitForGame } from './browser-ready.mjs';

import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
const dist=process.env.FLOW_DIST||'dist',out=process.argv[2]||'artifacts/player-facing';
await mkdir(out,{recursive:true});
const server=await preview({build:{outDir:dist},preview:{host:'127.0.0.1',port:0}});
const browser=await chromium.launch({executablePath:tools.audioBrowser(chromium),
 args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const rows=[];
async function direction(dir){
 const context=await browser.newContext({viewport:{width:844,height:390},
   hasTouch:true,isMobile:true,deviceScaleFactor:2});
 const page=await context.newPage(),cdp=await context.newCDPSession(page),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 try{
  await page.addInitScript(()=>localStorage.setItem('cinder.onboarding.v1','done'));
  const clock=new Date('2026-01-02T00:00:00Z');
  await page.clock.install({time:clock});await page.clock.pauseAt(new Date(+clock+1000));
  await page.goto(server.resolvedUrls.local[0]+'/?skipBench=1&native=android&touch=1');await waitForGame(page);
  const tap=async selector=>{
    const b=await page.locator(selector).boundingBox();
    assert.ok(b&&b.width>0&&b.height>0,selector);
    await page.touchscreen.tap(b.x+b.width/2,b.y+b.height/2);
  };
  await tap('#hubUtility');await page.locator('#hubSeed').fill('AUDIT-PLAIN');await tap('#hubRun button[type=submit]');
  for(let i=0;i<90;i++){if(await page.locator('#runKitPicker[open]').count())break;
    await page.clock.fastForward(17);await new Promise(r=>setTimeout(r,90));}
  await tap('#runKitPicker [data-starter-kit=oil]');
  const advance=async n=>{for(let i=0;i<n;i++)await page.clock.fastForward(18);};
  await advance(15);
  await page.evaluate(()=>window.__GAME_API__.setLightingBackend('legacy'));
  const snap=()=>page.evaluate(()=>{
    const {wizard:w,sim:s}=window.__MININOITA__,p=w.player;
    const c=document.querySelector('#actors'),v=window.__GAME_API__.getState().viewport;
    const x=Math.floor(p.x)+3-v.x,y=Math.floor(p.y)-v.y;
    const sx=x-4,sy=y-3,width=8,height=8;
    // Distinguish a missing face from actual sprite coverage. Draw the same unmodified
    // actor into a scratch canvas, using the exact production pose and camera transform.
    const isolated=document.createElement('canvas');
    isolated.width=c.width;isolated.height=c.height;
    const a=isolated.getContext('2d');a.translate(-v.x,-v.y);
    w.draw(a,false,s.ticks,false,false);
    const lens=ctx=>{
      const data=ctx.getImageData(sx,sy,width,height).data, scan=[];
      for(let i=0;i<data.length;i+=4)
        if(data[i]===149&&data[i+1]===255&&data[i+2]===241&&data[i+3]===255)scan.push(sx+(i/4)%width+.5-x);
      return scan.length?scan.reduce((a,b)=>a+b,0)/scan.length:null;
    };
    const spawn=window.__MININOITA__.dungeon.layout.spawn;
    return {t:s.ticks,x:p.x,y:p.y,axis:w.input.touchAxis,face:p.facing,
      lens:lens(c.getContext('2d')),isolatedLens:lens(a),bench:[spawn.x+15,spawn.y+7],
      aimX:w.aimX,aimY:w.aimY,
      casts:w.wands.casts,holding:w.casting,flights:w.wands.inFlight.map(f=>[f.x,f.y,f.vx,f.vy]),
      scale:visualViewport.scale};
  });
  const b=async(id,num)=>{
    const rect=await page.locator('#touch-controls [data-touch-id='+id+']').boundingBox();
    return {id:num,x:Math.round(rect.x+rect.width/2),y:Math.round(rect.y+rect.height/2)};
  };
  const t=(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
  const initial=await snap(),stick=await b('stick',1),cast=await b('cast',2);
  const walk={...stick,x:Math.max(4,Math.min(368,stick.x+dir*44))};
  const aim={...cast,x:cast.x-dir*34,y:cast.y-15};
  await t('touchStart',[stick,cast]);await t('touchMove',[walk,aim]);
  await advance(8);
  const active=await snap();
  await page.screenshot({path:out+'/touch-'+dir+'.png'});
  await t('touchEnd',[cast]);const one=await snap();
  await advance(3);await t('touchEnd',[stick]);
  const row={dir,initial,active,one,final:await snap(),errors};
  console.log('TOUCH_FACE',JSON.stringify(row));
  return row;
 }finally{await context.close();}
}
try{
 for(const dir of [-1,1])rows.push(await direction(dir));
 await writeFile(out+'/result.json',JSON.stringify({dist,rows},null,2));
 for(const r of rows){
  assert.deepEqual(r.errors,[]);
  assert.ok(r.dir*r.active.axis>.5&&r.dir*(r.active.x-r.initial.x)>4,JSON.stringify(r));
  assert.ok(r.active.lens*r.dir>0&&r.dir*(r.active.aimX-r.active.x)<0,JSON.stringify(r));
  assert.equal(r.active.lens,r.active.isolatedLens,'passive decor must not replace the visible hero face');
  if(r.dir>0){
    assert.ok(Math.abs(r.active.x+3-r.active.bench[0])<=9,'right walk overlaps the real workbench');
    assert.ok(Math.abs(r.active.y-r.active.bench[1])<=10);
  }
  assert.ok(r.active.casts>r.initial.casts&&r.one.axis===r.active.axis&&!r.one.holding&&
    !r.final.axis&&r.active.scale===1,JSON.stringify(r));
 }
}finally{await browser.close();await new Promise(r=>server.httpServer.close(r));}
