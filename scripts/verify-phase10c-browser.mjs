import assert from 'node:assert/strict';
import { mkdir,writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const path=process.argv[2]??'artifacts/phase10c/browser.json';
const dev=await createServer({server:{host:'127.0.0.1',port:0,hmr:false},logLevel:'error'});
let browser;
try{
  await dev.listen();
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:[
    '--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader',
  ]});
  const page=await browser.newPage({viewport:{width:1280,height:900}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+dev.httpServer.address().port);
  await page.waitForFunction(()=>!!window.__GAME_API__?.getMapValidationReport);
  await page.evaluate(async ()=>{
    const api=window.__GAME_API__;
    api.setLightingBackend('legacy');
    await api.startRoguelike('GRAMMAR-BLIND-9',{biomeId:'MINES'});
    api.setPaused(false);
  });
  const note=page.locator('.lore-note'),card=page.locator('.lore-plaque');
  const state=()=>page.evaluate(()=>{
    const {dungeon,sim}=window.__MININOITA__, p=dungeon.wizard.player;
    return {x:p.x,ticks:sim.ticks,casts:dungeon.wizard.wands.casts,
      overExit:dungeon.overExit,run:dungeon.run.state,active:document.activeElement?.id,
      note:document.querySelector('.lore-note')?.dataset.kind};
  });
  await note.waitFor({state:'visible'});
  assert.match(await note.innerText(),/下潜者须知/);
  assert.equal(await note.evaluate(e=>getComputedStyle(e).pointerEvents),'none');
  const visit=()=>page.evaluate(()=>{
    const {dungeon}=window.__MININOITA__,p=dungeon.wizard.player,q=dungeon.tower.plaque;
    if(!q)throw Error('No real plaque placement in the production map');
    p.x=q.x-p.width/2;p.y=q.y-p.height/2;p.vx=p.vy=0;
    return q;
  });
  const plaque=await visit();
  const worldClick=await page.evaluate(()=>{
    const c=document.getElementById('world'),b=c.getBoundingClientRect();
    for(const ry of [.64,.48,.38,.75])for(const rx of [.63,.57,.42,.35]){
      const x=b.left+b.width*rx,y=b.top+b.height*ry;
      if(document.elementFromPoint(x,y)===c)return {x,y};
    }
    throw Error('The gameplay canvas is covered');
  });
  const before=await state();
  await page.keyboard.down('d');
  await page.mouse.move(worldClick.x,worldClick.y);
  await page.mouse.down();
  await page.waitForFunction(({x,ticks,casts})=>{
    const {dungeon,sim}=window.__MININOITA__;
    return sim.ticks>ticks+3 && dungeon.wizard.player.x>x+1 && dungeon.wizard.wands.casts>casts;
  },before,{timeout:6000}).catch(async e=>{throw Error(JSON.stringify({before,after:await state()}),{cause:e});});
  await page.mouse.up();
  await page.keyboard.up('d');
  const moved=await state();
  await visit();
  await page.locator('.lore-plaque-hint').waitFor({state:'visible'});
  const focus=(await state()).active;
  await page.keyboard.down('e');
  await card.waitFor({state:'visible',timeout:6000});
  await page.keyboard.down('e');
  await page.keyboard.up('e');
  assert.equal(await card.isVisible(),true,'held E does not repeatedly toggle');
  assert.equal((await state()).active,focus,'no focus capture');
  assert.equal(await card.evaluate(e=>getComputedStyle(e).pointerEvents),'none');
  const reading=await state();
  assert.equal(reading.overExit,false);assert.equal(reading.run,'playing');
  await page.waitForFunction(t=>window.__MININOITA__.sim.ticks>t+2,reading.ticks);
  const walk=await state();
  await page.keyboard.down('d');
  await card.waitFor({state:'hidden'});
  await page.waitForFunction(x=>window.__MININOITA__.dungeon.wizard.player.x>x+1,walk.x,{timeout:5000});
  await page.keyboard.up('d');
  // Continuous movement and physics have already been proven above. Keep the actor fixed for key-only cases.
  await page.evaluate(()=>window.__GAME_API__.setPaused(true));
  await visit();await page.locator('.lore-plaque-hint').waitFor({state:'visible',timeout:6000});
  await page.keyboard.press('e');await card.waitFor({state:'visible',timeout:6000});
  await page.keyboard.press('Escape');await card.waitFor({state:'hidden'});
  assert.equal(await page.locator('#hubPauseLayer').isVisible(),false,'Esc closes only the plaque');
  await page.keyboard.press('e');await card.waitFor({state:'visible',timeout:6000});
  await page.keyboard.press('e');await card.waitFor({state:'hidden'});
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('mininoita_lore_v1')));
  assert.deepEqual(saved,['MINES']);

  await page.evaluate(()=>{
    const api=window.__GAME_API__;api.jumpToDepth(7,'CRYSTAL_HALL',[]);api.setPaused(false);
  });
  await page.waitForFunction(()=>document.querySelector('.lore-note')?.dataset.kind==='abyss');
  assert.match(await note.innerText(),/深度七/);
  await page.evaluate(()=>{
    const p=window.__MININOITA__.dungeon.wizard.player;p.hp=1;p.immunity=0;p.hurt(50,'结构坍塌');
  });
  await page.locator('#hubDeath').waitFor({state:'visible',timeout:10000});
  assert.match(await page.locator('#hubDeathEpitaph').innerText(),/拱顶撑了三百年/);
  await page.keyboard.press('r');
  await page.locator('#hubDeath').waitFor({state:'hidden'});

  await page.reload();
  await page.waitForFunction(()=>!!window.__GAME_API__?.getCompendium);
  await page.keyboard.press('j');
  await page.locator('#compendiumModal [data-category="plaques"]').click();
  const archive=page.locator('#compendiumModal [data-plaque="MINES"]');
  assert.match(await archive.innerText(),/勘探残牌 · 编号 014/);
  assert.match(await page.locator('#compendiumModal [data-category="plaques"]').innerText(),/1 \/ 6/);
  assert.doesNotMatch(await page.locator('#compendiumModal [data-plaque="FLOODED"]').innerText(),/水工日志/);
  assert.equal(await page.locator('#compendiumModal progress').evaluate(e=>e.max),44);
  const compact=await browser.newPage({viewport:{width:390,height:844}});
  compact.on('pageerror',e=>errors.push(e.message));
  await compact.goto('http://127.0.0.1:'+dev.httpServer.address().port);
  await compact.waitForFunction(()=>!!window.__GAME_API__?.startRoguelike);
  await compact.evaluate(async ()=>{
    const api=window.__GAME_API__;api.setLightingBackend('legacy');
    await api.startRoguelike('GRAMMAR-BLIND-9',{biomeId:'MINES'});
  });
  await compact.locator('.lore-note').waitFor({state:'visible'});
  const compactLayout=await compact.evaluate(()=>{
    const rect=id=>document.querySelector(id).getBoundingClientRect();
    return {noteTop:rect('.lore-note').top,hudBottom:rect('#wizardHUD').bottom,
      mapBottom:rect('#tacticalMap').bottom,stageBottom:rect('#stage').bottom};
  });
  assert.ok(compactLayout.noteTop>=Math.max(compactLayout.hudBottom,compactLayout.mapBottom),JSON.stringify(compactLayout));
  assert.ok(compactLayout.noteTop<compactLayout.stageBottom);
  assert.deepEqual(errors,[]);
  await mkdir(dirname(path),{recursive:true});
  await writeFile(path,JSON.stringify({passed:true,plaque,physicsDuringEpigraph:{before,moved},
    plaqueInput:{motionPassed:true,focusPreserved:true,escapeWithoutPause:true,repeatSafe:true},
    archiveAfterReload:saved,compactLayout,abyssDepth:7,deathCardAndRestart:true,errors},null,2)+'\n');
}finally{try{await browser?.close();}finally{await dev.close();}}
