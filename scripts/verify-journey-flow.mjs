// Real production entry + held keyboard or CDP touch; no coordinate writes and no jump/jet input.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import tools from './audio-browser.cjs';

const output=process.argv[2]||'artifacts/journey-flow.json';
const server=await preview({build:{outDir:process.env.FLOW_DIST||'dist'},preview:{host:'127.0.0.1',port:0}});
const url=server.resolvedUrls.local[0];
const browser=await chromium.launch({executablePath:tools.audioBrowser(chromium),
  args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const scopes=[['AUDIT-PLAIN','CORROSIVE',1280,720],['JOURNEY-2','FLOODED',844,390],
  ['JOURNEY-4','MINES',1280,720],['JOURNEY-5','FOUNDRY',915,412],
  ['JOURNEY-6','CRYSTAL_HALL',915,412],['JOURNEY-8','FROZEN_VAULT',844,390]];
const state=p=>p.evaluate(()=>{
  const d=window.__MININOITA__.dungeon,w=d.wizard,p=w.player;
  return {x:p.x,y:p.y,vx:p.vx,jet:p.jetting,thrust:!!w.input.thrust,axis:w.input.touchAxis||0,
    left:!!w.input.left,right:!!w.input.right,casts:w.wands.casts,dead:p.dead,playing:d.run.state,
    tick:d.sim.ticks,spawn:d.tower.spawn,dir:d.tower.openingDirection??1,drop:d.tower.openingDrop??0,
    first:d.tower.encounters[0],biome:d.run.biomeId,sandboxed:!!d.run.isSandboxed,
    trusted:window.journeyTrusted??0,scale:visualViewport.scale};
});
async function run([seed,biome,width,height]){
  const mobile=width<1000;
  const context=await browser.newContext({viewport:{width,height},isMobile:mobile,hasTouch:mobile,
    deviceScaleFactor:mobile?2:1});
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  try{
    await page.addInitScript(()=>{
      localStorage.setItem('cinder.onboarding.v1','done');window.journeyTrusted=0;
      addEventListener('pointerdown',e=>{if(e.isTrusted)window.journeyTrusted++;},true);
      addEventListener('keydown',e=>{if(e.isTrusted)window.journeyTrusted++;},true);
    });
    const t0=new Date('2026-01-01T00:00:00Z');
    await page.clock.install({time:t0});await page.clock.pauseAt(new Date(+t0+1000));
    await page.goto(url+'?skipBench=1'+(mobile?'&native=android&touch=1':''));
    await page.waitForFunction(()=>!!window.__GAME_API__);
    await page.evaluate(async seed=>{
      const a=window.__GAME_API__;a.setLightingBackend('legacy');
      await a.startRoguelike(seed,{starterKit:'oil',chooseKit:false,large:true});
    },seed);
    for(let i=0;i<18;i++)await page.clock.fastForward(18);
    const initial=await state(page);
    assert.equal(initial.biome,biome);assert.equal(initial.sandboxed,false);
    assert.equal(initial.playing,'playing');
    const cdp=await context.newCDPSession(page),key=initial.dir>0?'d':'a';
    if(mobile){
      const r=await page.locator('#touch-controls [data-touch-id=stick]').boundingBox();
      assert.ok(r&&r.width>0&&r.height>0);
      const p={x:r.x+r.width/2,y:r.y+r.height/2,id:1};
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[p]});
      await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...p,x:p.x+initial.dir*48}]});
    }else await page.keyboard.down(key);
    const samples=[];
    for(let n=0;n<18;n++){
      await page.evaluate(()=>window.__GAME_API__.stepTicks(5));
      const q=await state(page);samples.push(q);
      assert.equal(q.jet,false,JSON.stringify(q));assert.equal(q.thrust,false);assert.equal(q.dead,false);
      if((q.x-initial.x)*initial.dir>=96)break;
    }
    if(mobile)await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    else await page.keyboard.up(key);
    await page.clock.fastForward(18);
    const end=samples.at(-1),advance=(end.x-initial.x)*initial.dir;
    assert.ok(advance>=96,JSON.stringify({seed,advance,samples}));
    assert.equal(end.casts,initial.casts);
    assert.ok(end.trusted>initial.trusted);
    assert.ok(end.tick>initial.tick&&samples.every(q=>q.scale===1));
    assert.deepEqual(errors,[]);
    const row={seed,biome,width,height,direction:initial.dir,drop:initial.drop,advance,
      dy:end.y-initial.y,ticks:end.tick-initial.tick,jetting:0,casts:end.casts-initial.casts,errors};
    console.log(JSON.stringify(row));return row;
  }finally{await context.close();}
}
try{
  const rows=[];
  for(const scope of scopes)rows.push(await run(scope));
  await mkdir(dirname(output),{recursive:true});
  await writeFile(output,JSON.stringify({method:'production Chromium, trusted input, controlled game ticks, legacy diagnostic lighting',
    rows},null,2));
}finally{await browser.close();await new Promise(r=>server.httpServer.close(r));}
