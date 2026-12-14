// Real browser entry-point check for the 8B picker and tactical inspector.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const dir=resolve(process.argv[2]??'artifacts/phase-8b');
await mkdir(dir,{recursive:true});
const server=await createServer({server:{host:'127.0.0.1',port:0,hmr:false},logLevel:'error'});
const report={status:'running',errors:[]};
let browser;
try{
  await server.listen();
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:[
    '--enable-webgl','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader',
  ]});
  const page=await browser.newPage({viewport:{width:1360,height:920}});
  page.on('pageerror',e=>report.errors.push(e.message));
  await page.goto('http://127.0.0.1:'+server.httpServer.address().port);
  await page.waitForFunction(()=>!!window.__GAME_API__,null,{timeout:60000});
  await page.evaluate(()=>window.__GAME_API__.setLightingBackend('legacy'));
  await page.locator('#hubRun button[type=submit]').click({force:true,timeout:60000});
  await page.locator('#runKitPicker summary').click();
  const picker=page.locator('#starterPayload');
  const ids=await picker.locator('option').evaluateAll(els=>els.map(el=>el.value).filter(Boolean));
  assert.equal(ids.length,6);
  await picker.selectOption('PRISM_BEAM');
  await page.locator('[data-starter-kit=oil]').click({force:true});
  assert.ok(await page.evaluate(()=>window.__MININOITA__.dungeon.run.projectiles.includes('PRISM_BEAM')));
  const held=await page.evaluate(()=>window.__MININOITA__.wizard.wands.slots.map(w=>w.projectile));
  assert.deepEqual(held,['SPARK_BOLT','MINING_LASER']);
  await page.evaluate(()=>document.activeElement?.blur());
  await page.keyboard.press('KeyI');
  const inspector=page.locator('#wandInspector');
  await inspector.waitFor({state:'visible',timeout:12000});
  const info=await inspector.innerText();
  assert.match(info,/火花弹/);assert.match(info,/连招/);assert.match(info,/法力/);
  assert.equal(await inspector.locator('.wi-chain button').count(),3);
  await page.screenshot({path:join(dir,'8b-inspector.png'),timeout:90000});
  report.startingAlternatives=ids;
  report.inspector={stageCount:3,chineseSpellPreview:info.includes('火花弹')};
  assert.deepEqual(report.errors,[]);
  report.status='passed';
}catch(error){
  report.status='failed';report.failure=String(error);throw error;
}finally{
  await writeFile(join(dir,'browser-8b.json'),JSON.stringify(report,null,2)+'\n');
  try{await browser?.close();}catch(error){
  report.status='failed';report.failure=String(error);throw error;
}finally{await server.close();}
}
