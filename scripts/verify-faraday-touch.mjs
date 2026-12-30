// Served release, production floors, real trusted touch. Only player positioning and the test clock are assisted.
// No direct calls to interact, equip, advance depth, mutate a boss phase/health, or write circuit materials.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { preview } from 'vite';
import { chromium } from 'playwright-core';
import tools from './audio-browser.cjs';

const dist = process.env.FLOW_DIST || 'dist';
const server = await preview({ build:{outDir:dist}, preview:{host:'127.0.0.1',port:0,open:false} });
const browser = await chromium.launch({executablePath:tools.audioBrowser(chromium),
  args:['--no-sandbox','--enable-webgl','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const ctxKey = '#touch-controls [data-touch-id=interact]', castKey = '#touch-controls [data-touch-id=cast]';
async function run(width,height) {
  const ctx = await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:2});
  const page = await ctx.newPage(), cdp = await ctx.newCDPSession(page), errors = [];
  const log=(stage,fields={})=>console.log(JSON.stringify({viewport:[width,height],stage,...fields}));
  const screenshot=async name=>{
    if (!process.env.FARADAY_EVIDENCE) return;
    await mkdir(process.env.FARADAY_EVIDENCE,{recursive:true});
    await page.screenshot({path:join(process.env.FARADAY_EVIDENCE,width+'-'+name+'.png'),scale:'css'});
  };
  page.on('pageerror',e=>{errors.push(e.message); console.error('PAGE_ERROR',e.message);});
  await page.clock.install({time:new Date('2026-01-01T00:00:00Z')});
  await page.clock.pauseAt(new Date('2026-01-01T00:00:02Z'));
  await page.addInitScript(()=>{
    localStorage.setItem('cinder.onboarding.v1','done');
    window.__trustedTouch=[];
    window.addEventListener('pointerdown',e=>{
      if(e.isTrusted&&e.pointerType==='touch') {
        const el=e.target.closest('[data-touch-id],button');
        if(el) window.__trustedTouch.push({id:el.dataset.touchId??el.id,label:el.textContent});
      }
    },true);
  });
  await page.goto(server.resolvedUrls.local[0]+'?skipBench=1&native=android&touch=1');
  const end=Date.now()+45000;
  while(!await page.evaluate(()=>!!window.__GAME_API__)) {
    if(Date.now()>end) throw Error('Production boot timed out');
    await new Promise(r=>setTimeout(r,60));
  }
  const clock = (ms=17) => page.clock.fastForward(ms);
  const step = async(n=1) => {await page.evaluate(n=>window.__GAME_API__.stepTicks(n),n); await clock();};
  // Let the production pipeline present the level; an undrawn canvas plus a working overlay is not visual QA.
  for(let i=0;i<180;i++) {
    if(await page.locator('#world').getAttribute('data-render-init')==='ready') break;
    await clock(34);
  }
  assert.equal(await page.locator('#world').getAttribute('data-render-init'),'ready','real GPU resources finished');
  const center = async s => {
    const box=await page.locator(s).first().boundingBox();
    if(!box||!box.width||!box.height) throw Error('Not visible: '+s+' '+await page.evaluate(()=>
      JSON.stringify({dialogs:[...document.querySelectorAll('dialog[open]')].map(d=>d.id),
        hud:document.querySelector('#touch-controls')?.dataset.mode,body:document.body.dataset.mode})));
    return {x:box.x+box.width/2,y:box.y+box.height/2};
  };
  const tap = async s => {const p=await center(s);await page.touchscreen.tap(p.x,p.y);await clock();};
  const state = () => page.evaluate(()=>{
    const d=window.__MININOITA__.dungeon,b=d.boss?.snapshot(),p=d.wizard.player;
    return {tick:d.sim.ticks,depth:d.run.floor,layout:d.layout?.title,state:d.run.state,x:p.x,y:p.y,hp:p.hp,
      renderer:document.querySelector('#world')?.dataset.lightingBackend,
      seed:d.run.seed,phase:b?.phase,bossHp:b?.hp,shell:b?.shellHp,recovered:b?.recovered,casts:d.wizard.wands.casts,
      struck:b?.events.chainsBroken, releases:b?.anchors.map(a=>a.release),
      cta:document.querySelector('[data-touch-id=interact]')?.textContent};
  });
  const pose = async(x,y) => {
    await page.evaluate(([x,y])=>{
      const d=window.__MININOITA__.dungeon,p=d.wizard.player;
      p.x=x;p.y=y;p.vx=p.vy=0;d.camera.snap(d.sim.world,x+3,y+6);d.updateWindow();
    },[x,y]);
    await step();
  };
  const socketCell = (x,y) => page.evaluate(([x,y])=>{
    const w=window.__MININOITA__.sim.world;
    return w.mat[y*w.width+x];
  },[x,y]);
  const use = async(label) => {
    const a=await state();assert.equal(a.cta,label,JSON.stringify(a));
    await tap(ctxKey);
    const last=await page.evaluate(()=>window.__trustedTouch.at(-1));
    assert.deepEqual(last,{id:'interact',label}); return a;
  };
  const portal = async() => {
    const e=await page.evaluate(()=>window.__MININOITA__.dungeon.layout.exit);
    await pose(e.x+3,e.y+3); await use('下潜');
  };
  const rest = async() => {
    assert.equal((await state()).state,'rest');
    await tap('#rewardGrid button:not([disabled])'); await tap('#descendFloor');
    for(let i=0;i<10 && (await page.locator('#shrineLoading[open],.floor-loading').count());i++) await clock(34);
    assert.equal(await page.locator('#shrineLoading[open],.floor-loading').count(),0);
    await step();
  };
  try {
    // Public production start with a named seed and the actual kit card (no replacement factory).
    await page.evaluate(()=>window.__GAME_API__.startRoguelike('AUDIT-PLAIN',{chooseKit:true}));
    await tap('#runKitPicker [data-starter-kit=oil]');
    await page.locator('.floor-loading').waitFor({state:'detached'});
    await page.evaluate(()=>window.__GAME_API__.setPaused(true));
    log('production entry',await state());
    for(let i=1;i<=2;i++) {await portal(); await rest();log('production floor',await state());}
    await portal(); await page.locator('#storyScene[open]').waitFor({state:'visible'});
    await tap('#skipStory'); await step();
    assert.equal((await state()).bossHp,330);
    const geometry=await page.evaluate(()=>{
      const boss=document.querySelector('#crucibleHud'),rect=boss.getBoundingClientRect();
      const label=boss.querySelector('.cr-compact').innerText;
      const controls='#touch-controls button,#wizardHUD,#tacticalMapDock,#riggingDock button';
      const edges=[...document.querySelectorAll(controls)]
        .map(n=>({id:n.id||n.dataset.touchId,r:n.getBoundingClientRect()})).filter(({r})=>r.width&&r.height);
      const core={left:innerWidth*.25,right:innerWidth*.75,top:innerHeight*.225,bottom:innerHeight*.775};
      const area=r=>Math.max(0,Math.min(rect.right,r.right)-Math.max(rect.left,r.left))
        *Math.max(0,Math.min(rect.bottom,r.bottom)-Math.max(rect.top,r.top));
      return {width:rect.width,height:rect.height,label,center:area(core),
        overlaps:edges.filter(({r})=>area(r)>0).map(({id})=>id)};
    });
    assert.ok(geometry.height>0&&geometry.height<=28,JSON.stringify(geometry));
    assert.equal(geometry.center,0); assert.deepEqual(geometry.overlaps,[]);
    assert.match(geometry.label,/法拉第.*节点 3\/3/);
    log('phase 1 HUD',geometry);
    for(const x of [644,800,956]) {
      await pose(x-18,692);
      const arrow=await page.locator('#wayfinder').getAttribute('data-x');
      assert.equal(Number(arrow),x,'compass directs to the nearby, usable regulator');
      const before=await socketCell(x,704);
      if(x===644) await screenshot('regulator');
      const a=await use('装线圈'),after=await socketCell(x,704);
      assert.equal(before,0);assert.equal(after,51);
      log('trusted regulator',{x,before,after,tick:a.tick});
    }
    await pose(772,680);
    for(let i=0;i<30&&(await state()).phase===1;i++) await step(10);
    const open=await state();assert.equal(open.phase,2,JSON.stringify(open));assert.equal(open.struck,3);
    log('real field releases',open);
    await pose(790,667);
    const m0=await socketCell(800,651);await use('放磁锚');const m1=await socketCell(800,651);
    assert.equal(m0,0);assert.equal(m1,49);
    const magnets=await page.evaluate(()=>{
      const w=window.__MININOITA__.sim.world;let n=0;
      for(let y=646;y<658;y++) for(let x=790;x<811;x++) n+=Number(w.mat[y*w.width+x]===49);
      return n;
    });
    assert.equal(magnets,48);log('trusted magnet',{before:m0,after:m1,magnets});
    await pose(770,677);
    for(let i=0;i<25&&(await state()).phase===2;i++) await step(8);
    const exposed=await state();
    assert.equal(exposed.phase,3,JSON.stringify(exposed));assert.equal(exposed.recovered,'磁反制');
    assert.equal(exposed.bossHp,330);log('physical projectile return',exposed);
    await pose(775,678);await step(14);await clock(240);
    const fire=await center(castKey);
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...fire,id:7}]});
    await clock(180);
    for(let j=0;j<32&&(await state()).bossHp>0;j++){
      await step(40);if(j%3===0) log('held combat',await state());
    }
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    const victory=await state();assert.equal(victory.bossHp,0,JSON.stringify(victory));assert.ok(victory.casts>0);
    log('real combat victory',victory);await screenshot('victory');
    const exit=await page.evaluate(()=>window.__MININOITA__.dungeon.tower.cathedral.portals.abyss);
    await pose(exit.x-26,exit.y+8);
    const beforeWalk=await state();assert.notEqual(beforeWalk.cta,'下潜');
    const pad=await center('#touch-controls [data-touch-id=stick]');
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...pad,id:8}]});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:pad.x+38,y:pad.y,id:8}]});
    for(let i=0;i<12 && (await state()).cta!=='下潜';i++) await step(3);
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    const walked=await state();assert.ok(walked.x>beforeWalk.x+12,JSON.stringify(walked));
    await use('下潜');log('trusted joystick crosses D3 exit',{from:beforeWalk.x,to:walked.x});
    await rest();
    const fourth=await state();assert.equal(fourth.depth,4);assert.ok(fourth.bossHp>0);
    assert.deepEqual(errors,[]);log('Depth 4 reached',{...fourth,errors:0,assistance:'positioning + clock'});
  } finally { await ctx.close(); }
}
try {
  for(const [w,h] of [[844,390],[915,412]]) if(!process.env.FARADAY_VIEW||+process.env.FARADAY_VIEW===w) await run(w,h);
} finally {await browser.close();await server.close();}
