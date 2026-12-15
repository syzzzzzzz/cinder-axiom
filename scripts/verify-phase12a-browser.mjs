import assert from 'node:assert/strict';
import { mkdir,writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
const output=process.argv[2]??'artifacts/phase12a';
const dev=await createServer({logLevel:'error',server:{host:'127.0.0.1',port:0,hmr:false}});
let browser;
try {
  await dev.listen();
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:[
    '--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader',
  ]});
  const page=await browser.newPage({viewport:{width:980,height:700}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+dev.httpServer.address().port);
  await page.waitForFunction(()=>Boolean(window.__GAME_API__?.getPerformanceState));
  const isolated=await page.evaluate(async()=>{
    const {PressureStencil}=await import('/src/physics/PressureStencil.ts');
    const mask=Uint8Array.from({length:80*67},(_,i)=>i%11===0||i%17===0?1:0);
    const a=new PressureStencil(80,67),b=new PressureStencil(80,67,()=>null);
    a.refresh(mask,1);b.refresh(mask,1);
    try {
      for(let attempt=0;attempt<100&&!a.ready(1);attempt++)await new Promise(r=>setTimeout(r,10));
      return {accepted:a.accepted,ready:a.ready(1),
        exact:a.values.every((value,i)=>Object.is(value,b.values[i]))};
    } finally {a.dispose();b.dispose();}
  });
  assert.deepEqual(isolated,{accepted:1,ready:true,exact:true});
  const ui=await page.evaluate(async ()=>{
    const api=window.__GAME_API__;
    await api.startRoguelike('PHASE-12A-LIVE',{biomeId:'MINES'});
    api.setPaused(true);
    const eco=api.setAdaptiveQuality('eco');
    const best=api.setAdaptiveQuality('highest');
    api.toggleDebugBar(true);
    return {eco,best,renderer:window.__DEBUG_METRICS__.graphics};
  });
  assert.equal(ui.eco.fieldCadence,2);
  assert.equal(ui.best.fieldCadence,1);
  assert.equal(ui.best.tier,0);
  assert.equal(ui.renderer.hardwareAccelerated,false);
  await page.waitForFunction(()=>!document.querySelector('#performanceSettings').hidden);
  assert.deepEqual(errors,[]);
  await mkdir(output,{recursive:true});
  await writeFile(output+'/browser-smoke.json',JSON.stringify({passed:true,isolated,ui,errors},null,2)+'\n');
}finally{try{await browser?.close();}finally{await dev.close();}}
