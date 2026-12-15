// Check the real browser selects the validated macro generator rather than a stand-alone fixture.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const dir=resolve(process.argv[2]??'artifacts/phase-9a');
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
  await page.waitForFunction(()=>!!window.__GAME_API__?.getMapValidationReport,null,{timeout:60000});
  const opened=await page.evaluate(async ()=>{
    const a=window.__GAME_API__;
    a.setLightingBackend('legacy');
    const state=await a.startRoguelike('MACRO-9A-QA',{biomeId:'MINES'});
    a.setPaused(true);
    return {state,validation:a.getMapValidationReport()};
  });
  report.opened=opened;
  assert.equal(opened.state.worldWidth,1600);
  assert.equal(opened.state.worldHeight,960);
  for(const name of ['criticalPathReachable','spawnSafe','secretRoomSealed','breachClearanceValid','entitiesUnstuck'])
    assert.equal(opened.validation?.[name],true,name);
  assert.deepEqual(report.errors,[]);
  report.status='passed';
}catch(error){
  report.status='failed';report.failure=String(error);throw error;
}finally{
  await writeFile(join(dir,'browser-9a.json'),JSON.stringify(report,null,2)+'\n');
  try{await browser?.close();}finally{await server.close();}
}
