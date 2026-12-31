// Natural-clock smoke of a real run. Read-only instrumentation; only trusted UI input moves the player.
// Wall time spent in the menu or stopped by a slow renderer must never be sold as minutes of content.
import {chromium} from 'playwright-core';
import {preview} from 'vite';
import {writeFile} from 'node:fs/promises';
import {performance} from 'node:perf_hooks';
import tools from './audio-browser.cjs';
import {waitForGame} from './browser-ready.mjs';

const path=process.argv[2]||'/tmp/expedition-leg.json',maxSeconds=Number(process.argv[3]||120);
const server=await preview({build:{outDir:process.env.FLOW_DIST||'dist'},preview:{host:'127.0.0.1',port:0}});
const browser=await chromium.launch({executablePath:tools.audioBrowser(chromium),
  args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:844,height:390},deviceScaleFactor:1});
page.setDefaultTimeout(180000);const rows=[],errors=[];let entry,plan,index=0,start,trusted=0;
page.on('pageerror',e=>errors.push(String(e.message)));
async function read(){
  return page.evaluate(()=>{
    const d=window.__MININOITA__.dungeon,p=d.wizard.player,c=d.camera;
    const rect=document.getElementById('world').getBoundingClientRect();
    const enemy=d.enemies.targets.filter(e=>!e.dead&&Math.abs(e.x-p.x)<128&&Math.abs(e.y-p.y)<65)
      .sort((a,b)=>Math.hypot(a.x-p.x,a.y-p.y)-Math.hypot(b.x-p.x,b.y-p.y))[0];
    const aim=enemy?{x:rect.left+(enemy.x+3-c.x)*rect.width/c.width,
      y:rect.top+(enemy.y+3-c.y)*rect.height/c.height}:null;
    return {tick:d.sim.ticks,x:p.x+3,y:p.y+12,hp:p.hp,dead:p.dead,playing:d.run.state,casts:d.wizard.wands.casts,
      kills:d.run.kills,pending:!!d.run.ascension.offers?.length,aim,
      input:{left:!!d.wizard.input.left,right:!!d.wizard.input.right,thrust:!!d.wizard.input.thrust},
      trusted:window.fieldTrusted,charge:d.run.ascension.charge,biome:d.run.biomeId,seed:d.run.seed,
      near:d.run.expedition.events.find(q=>q.field&&q.state==='active'&&Math.hypot(q.x-p.x-3,q.y-p.y-9)<18)?.id,
      nearChest:d.chestNearby,key:d.run.expedition.events.find(q=>q.id==='gallery_key')?.field?.key};
  });
}
try{
  await page.addInitScript(()=>{
    window.fieldTrusted=0;
    for(const ev of ['keydown','keyup','pointerdown','pointerup'])addEventListener(ev,e=>{
      if(e.isTrusted)window.fieldTrusted++;
    },true);
  });
  await page.goto(server.resolvedUrls.local[0]+'?skipBench=1');
  await waitForGame(page,180000);
  await page.locator('#hubStart').click();
  await page.waitForFunction(()=>window.__MININOITA__?.dungeon?.run?.state==='playing'&&
    window.__MININOITA__.dungeon.tower?.journey?.length&&document.querySelector('#modeHub')?.hidden);
  entry=await read();start=performance.now();console.log('First natural frame',entry.biome,entry.seed,entry.tick);
  plan=await page.evaluate(()=>{
    const d=window.__MININOITA__.dungeon,t=d.tower,r=d.run.expedition.events.find(q=>q.id==='gallery_key');
    const side=r&&t.regionalJourneys?.[r.field.area];
    if(!side)return {target:'core',points:t.journey};
    const lock=t.regionalJourneys.find(v=>v.reward?.x===r.field.lock.x&&v.reward?.y===r.field.lock.y);
    const points=[...t.journey.slice(0,side.entry+1),...side.path.slice(1),...side.returnPath.slice(1)];
    if(lock&&lock.entry>=side.returnAt){
      points.push(...t.journey.slice(side.returnAt+1,lock.entry+1),...lock.path.slice(1));
    }else points.push(...t.journey.slice(side.returnAt+1));
    return {target:r.id,points};
  });
  let held='',last=entry,fire=false,certWall=0,stuck=0,lastAt=performance.now();
  while(performance.now()-start<maxSeconds*1000){
    const s=await read(),now=performance.now();
    // Reject timeouts, dead time, menu time, stalls without progress, and intervals without game input.
    if(s.playing==='playing'&&last.playing==='playing'&&s.tick>last.tick&&!s.dead&&!last.dead&&held&&
      (s.input.left||s.input.right||last.input.left||last.input.right)&&
      (Math.hypot(s.x-last.x,s.y-last.y)>.3||s.casts>last.casts||s.kills>last.kills))
      certWall+=Math.min(now-lastAt,2000);
    rows.push({wall:Math.round(now-start),certWall:Math.round(certWall),...s,aim:undefined});
    if(rows.length%20===0)console.log('Sample (wall/engaged ms, pose, tick)',Math.round(now-start),
      Math.round(certWall),Math.round(s.x),Math.round(s.y),s.tick);
    if(s.dead||s.playing==='dead')break;
    while(index+1<plan.points.length&&Math.abs(plan.points[index].x-s.x)<16&&
      Math.abs(plan.points[index].y-s.y)<25)index++;
    if(s.pending){await page.keyboard.press('1');await page.waitForTimeout(100);last=s;lastAt=now;continue;}
    const dst=plan.points[index],key=dst.x>s.x?'d':'a';
    if(held!==key){if(held)await page.keyboard.up(held);await page.keyboard.down(key);held=key;}
    const stalled=s.tick>last.tick&&Math.hypot(s.x-last.x,s.y-last.y)<.8;
    stuck=stalled?stuck+1:0;
    if((s.y-dst.y>9||stuck>=2)&&s.tick>last.tick){
      await page.keyboard.down('w');await page.waitForTimeout(140);await page.keyboard.up('w');
    }
    if(s.aim&&s.aim.x>2&&s.aim.x<842&&s.aim.y>2&&s.aim.y<388){
      await page.mouse.move(s.aim.x,s.aim.y);
      if(!fire){await page.mouse.down();fire=true;}
    }else if(fire){await page.mouse.up();fire=false;}
    if(s.near||s.nearChest>=0)await page.keyboard.press('e');
    if(index===plan.points.length-1&&Math.hypot(s.x-dst.x,s.y-dst.y)<18)break;
    lastAt=now;last=s;await page.waitForTimeout(190);
  }
  trusted=rows.at(-1)?.trusted??0;
  if(held)await page.keyboard.up(held);
  if(fire)await page.mouse.up();
}finally{
  const method='production dist / natural-clock Chromium / SwiftShader / trusted input / no warps or synthetic ticks';
  const result={method,
    target:plan?.target,routeStep:index,elapsedAfterEntryMs:start?Math.round(performance.now()-start):0,
    sampledEngagedMs:rows.at(-1)?.certWall||0,trusted,entry:entry?{...entry,aim:undefined}:null,
    final:rows.at(-1),errors,rows};
  await writeFile(path,JSON.stringify(result,null,2));console.log(JSON.stringify({...result,rows:rows.length}));
  await browser.close();await new Promise(r=>server.httpServer.close(r));
}
