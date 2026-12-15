// Live story fit: a generated landmark, the real E interaction, and the boss fixture.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import browserTools from './audio-browser.cjs';

const output=process.argv[2]??'artifacts/ost24-story-fit.json';
const server=await createServer({logLevel:'error',server:{host:'127.0.0.1',port:0,hmr:false}});
let browser;
try {
  await server.listen();
  browser=await chromium.launch({executablePath:browserTools.audioBrowser(chromium),args:[
    '--no-sandbox','--disable-webgl',
  ]});
  const page=await browser.newPage({viewport:{width:1200,height:820}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/?skipBench=1');
  await page.locator('[data-page="sandbox"]').click();
  await page.waitForFunction(()=>window.__DEBUG_METRICS__?.audio.state==='running');
  await page.evaluate(async ()=>{
    const a=window.__GAME_API__;
    await a.startRoguelike('GRAMMAR-BLIND-9',{biomeId:'MINES',chooseKit:false});
    a.setPaused(false);
    window.__MININOITA__.dungeon.enemies.audioTargets.length=0;
  });
  const expected=async(reason,id)=>{
    await page.waitForFunction(({reason,id})=>{
      const t=window.__DEBUG_METRICS__?.audio.track;
      return t?.cueId===id&&t?.cueReason===reason;
    },{reason,id},{timeout:10000}).catch(async error=>{
      throw Error(JSON.stringify(await page.evaluate(()=>{
        const {boss,wizard,tower}=window.__MININOITA__.dungeon,p=wizard.player;
        const inside=(r,x,y)=>x>=r.x&&y>=r.y&&x<r.x+r.width&&y<r.y+r.height;
        return {track:window.__DEBUG_METRICS__.audio.track,player:{x:p.x,y:p.y},
          boss:boss&&{x:boss.x,y:boss.y,phase:boss.phase,dead:boss.dead},
          playerRooms:tower?.rooms.filter(r=>inside(r,p.x,p.y)),
          bossRooms:boss&&tower?.rooms.filter(r=>inside(r,boss.x,boss.y))};
      })),{cause:error});
    });
    return page.evaluate(()=>window.__DEBUG_METRICS__.audio.track);
  };
  const plaque=await page.evaluate(()=>{
    const d=window.__MININOITA__.dungeon, tower=d.tower, p=d.wizard.player, q=tower.plaque, land=tower.landmark;
    if(!q||!land)throw Error('Expected real generated landmark and plaque');
    p.x=q.x-p.width/2;p.y=q.y-p.height/2;p.vx=p.vy=0;p.immunity=10000;
    return {x:q.x,y:q.y,land,biome:q.biome};
  });
  const landmark=await expected('landmark','landmark_mines');
  await page.locator('.lore-plaque-hint').waitFor({state:'visible',timeout:12000});
  await page.keyboard.press('e');
  const card=page.locator('.lore-plaque');
  await card.waitFor({state:'visible',timeout:12000});
  assert.match(await card.innerText(),/勘探残牌/);
  const reading=await expected('plaque','lore_plaque');
  await page.keyboard.press('Escape');
  await card.waitFor({state:'hidden',timeout:5000});
  await page.evaluate(()=>{
    const a=window.__GAME_API__,d=window.__MININOITA__.dungeon,p=d.wizard.player,e=d.layout.exit;
    a.setPaused(true);
    p.x=e.x+e.width/2-p.width/2;p.y=e.y+e.height/2-p.height/2;p.vx=p.vy=0;
    if(!d.overExit)throw Error('Expected real stair portal');
  });
  await page.keyboard.press('e');
  const shrine=await expected('sanctum','sanctum');
  await page.evaluate(()=>{
    const a=window.__GAME_API__,d=window.__MININOITA__.dungeon;
    a.jumpToBoss();
    document.getElementById('skipStory')?.click();
    const b=d.boss,p=d.wizard.player;
    if(!b)throw Error('Expected real Boss arena');
    a.setPaused(true);
    p.x=b.x-4;p.y=b.y;p.vx=p.vy=0;p.immunity=10000;
  });
  const omen=await expected('boss','boss_omen');
  await page.evaluate(()=>{
    const b=window.__MININOITA__.dungeon.boss;
    b.core.hurt(5000,'腐蚀','ACID_FLASK');
    b.core.hurt(850,'direct','SPARK_BOLT');
    if(b.phase!==3)throw Error('Expected real phase-three crossing');
  });
  const boss=await expected('boss','boss_crucible');
  assert.equal(boss.bpm,150);assert.equal(boss.transposeSemitones,1);
  const portal=async(id)=>{
    await page.evaluate(id=>{
      const a=window.__GAME_API__,d=window.__MININOITA__.dungeon,p=d.wizard.player;
      if(id==='abyss')a.jumpToBoss();
      document.getElementById('skipStory')?.click();
      a.setPaused(true);
      const b=d.boss, q=d.tower.cathedral.portals[id];
      // Drive the real damage/defeat code quickly, then use an authentic end portal by keyboard.
      b.core.hurt(5000,'腐蚀','ACID_FLASK'); b.core.hurt(5000,'腐蚀','ACID_FLASK');
      p.x=q.x+q.width/2-p.width/2;p.y=q.y+q.height/2-p.height/2;p.vx=p.vy=0;p.immunity=10000;
      if(!b.dead||d.bossPortal!==id)throw Error('Expected open defeated-Boss portal '+id);
    },id);
    await page.keyboard.press('e');
  };
  await portal('victory');
  const ending=await expected('ending','sanctum');
  await portal('abyss');
  const abyss=await expected('abyss','abyss_whisper');
  assert.equal(await page.evaluate(()=>window.__MININOITA__.dungeon.run.floor),5);
  const result={passed:true,browser:browser.version(),realLandmark:plaque,landmark:landmark.cueId,
    reading:reading.cueId,shrine:shrine.cueId,omen:omen.cueId,boss:boss.cueId,ending:ending.cueId,abyss:abyss.cueId,errors};
  assert.deepEqual(errors,[]);
  await mkdir(dirname(output),{recursive:true});
  await writeFile(output,JSON.stringify(result,null,2)+'\n');
  console.log(JSON.stringify(result));
}finally{await browser?.close();await server.close();}
