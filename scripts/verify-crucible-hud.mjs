// Exercise the running game's real combat and HUD; no fabricated DOM values.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
const out=process.argv[2]||'artifacts/phase-9c';
await mkdir(out,{recursive:true});
const server=await createServer({server:{host:'127.0.0.1',port:0,hmr:false},logLevel:'error'});
let browser;
try{
  await server.listen();
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,
    args:['--enable-webgl','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:1360,height:920}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+server.httpServer.address().port);
  await page.waitForFunction(()=>!!window.__GAME_API__);
  await page.evaluate(()=>{
    const api=window.__GAME_API__;api.setLightingBackend('legacy');api.jumpToBoss();
    document.getElementById('skipStory')?.click();api.setPaused(true);
  });
  const view=page.locator('#crucibleHud');
  await view.waitFor({timeout:60000});
  assert.deepEqual(await view.locator('progress').evaluateAll(nodes=>nodes.map(n=>[n.value,n.max])),[[300,300],[1200,1200]]);
  await page.locator('#crucibleHud').screenshot({path:join(out,'crucible-hud.png')});
  await page.evaluate(()=>window.__MININOITA__.dungeon.boss.core.hurt(100,'direct','SPARK_BOLT'));
  await page.waitForFunction(()=>document.querySelector('#crucibleShell').value===280);
  const label=await view.innerText();
  await page.evaluate(()=>window.__GAME_API__.setMode('SANDBOX'));
  assert.equal(await view.isVisible(),false);assert.deepEqual(errors,[]);
  await writeFile(join(out,'hud-browser.json'),JSON.stringify({pass:true,initialShell:300,
    after100DirectDamage:280,core:1200,hudText:label,unmountsOutsideEncounter:true},null,2)+'\n');
}finally{try{await browser?.close();}finally{await server.close();}}
