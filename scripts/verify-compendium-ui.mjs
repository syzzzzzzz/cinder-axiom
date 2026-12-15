import assert from 'node:assert/strict';
import { mkdir,writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
const dir=process.argv[2]??'artifacts/phase-10a';
await mkdir(dir,{recursive:true});
const server=await createServer({server:{host:'127.0.0.1',port:0,hmr:false},logLevel:'error'});
let browser;
try{
  await server.listen();
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,
    args:['--disable-webgl']});
  const context=await browser.newContext({viewport:{width:900,height:620}});let p=await context.newPage();const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.goto('http://127.0.0.1:'+server.httpServer.address().port);
  await p.waitForFunction(()=>!!window.__GAME_API__);
  await p.locator('#hubUtility').click();
  await p.locator('[data-open-compendium="hubRecommend"]').click();
  let book=p.locator('#compendiumModal');
  assert.equal(await book.locator('[data-category]').count(),4);
  await book.locator('[data-category=L]').click();
  assert.match(await book.locator('[data-entry=L01]').innerText(),/实验线索/);
  assert.doesNotMatch(await book.locator('[data-entry=L01]').innerText(),/棱镜三裂/);
  await p.keyboard.press('KeyJ');assert.equal(await book.isVisible(),false);
  const split=await p.evaluate(async()=>{
    const api=window.__GAME_API__;api.setLightingBackend('legacy');api.setMode('SANDBOX');api.setPaused(true);
    await new Promise(requestAnimationFrame);
    api.paintWorldLine('AIR',18,40,77,40,4);api.paintWorldLine('PRISM_CRYSTAL',48,40,48,40,1);
    const sim=window.__MININOITA__.sim;
    const {tracePrism}=await import('/src/gameplay/ElementSpells.ts');
    const fire=()=>tracePrism(sim,24,40,0,()=>{},()=>undefined,()=>{});
    const focus=document.activeElement;
    const rays=fire();const first=localStorage.getItem('mininoita_compendium_v1');fire();
    return {children:rays.filter(r=>r.depth===1).length,mode:JSON.parse(first).unlocked.L01.mode,
      duplicateNoWrite:first===localStorage.getItem('mininoita_compendium_v1'),focusRetained:focus===document.activeElement};
  });
  assert.deepEqual(split,{children:3,mode:'SANDBOX',duplicateNoWrite:true,focusRetained:true});
  assert.match(await p.locator('#discoveryToast').innerText(),/棱镜三裂/);
  await p.locator('#discoveryToast').waitFor({state:'hidden',timeout:10000});
  await p.close();p=await context.newPage();p.on('pageerror',e=>errors.push(e.message));
  await p.goto('http://127.0.0.1:'+server.httpServer.address().port,{waitUntil:'domcontentloaded',timeout:90000});
  await p.waitForFunction(()=>!!window.__GAME_API__,null,{timeout:90000});
  book=p.locator('#compendiumModal');await p.keyboard.press('KeyJ');await book.locator('[data-category=L]').click();
  const entry=await book.locator('[data-entry=L01]').innerText();
  assert.match(entry,/原理/);assert.match(entry,/技巧/);assert.match(entry,/棱镜三裂/);
  await book.screenshot({path:dir+'/compendium.png'});
  assert.deepEqual(errors,[]);
  await writeFile(dir+'/compendium-browser.json',JSON.stringify({pass:true,...split,persistedReload:true,entry},null,2)+'\n');
}finally{try{await browser?.close();}finally{await server.close();}}
