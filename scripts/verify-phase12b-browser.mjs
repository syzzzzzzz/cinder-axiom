import assert from 'node:assert/strict';
import { mkdir,writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const out=process.argv[2]??'artifacts/phase12b';
const dev=await createServer({logLevel:'error',server:{host:'127.0.0.1',port:0,hmr:false}});
let browser;
try {
  await dev.listen();
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:[
    '--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader',
  ]});
  const page=await browser.newPage({viewport:{width:1280,height:900},deviceScaleFactor:1});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+dev.httpServer.address().port);
  await page.waitForFunction(()=>Boolean(window.__GAME_API__?.getStructureState));
  await mkdir(out,{recursive:true});
  await page.evaluate(()=>{
    const a=window.__GAME_API__;
    a.setAdaptiveQuality('highest');
    a.loadPreset('STRUCTURE_WORKSHOP');
    a.setPaused(true);
    a.setLightingBackend('rc');
  });
  const present=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const step=async n=>{await page.evaluate(n=>window.__GAME_API__.stepTicks(n),n);await present();};
  const state=()=>page.evaluate(()=>{
    const a=window.__GAME_API__;
    return {...a.getStructureState(),tick:window.__MININOITA__.sim.ticks,steps:a.getLiquidReflectionSteps()};
  });
  const basin=()=>page.evaluate(()=>{
    const {world:w}=window.__MININOITA__.sim;
    let water=0,mainDebris=0;
    for(const m of w.mat)if(m===3)water++; // WATER
    for(let y=182;y<227;y++)for(let x=36;x<190;x++){
      if(x>=38&&x<44)continue; // the bank support is not fallen material
      const m=w.mat[y*w.width+x];
      if(m===1||m===4||m===19)mainDebris++; // STONE, WOOD, CRYSTAL
    }
    return {water,mainDebris};
  });
  const crop=page.locator('#stage');
  const shot=async label=>{await present();await crop.screenshot({path:out+'/structure-'+label+'.png'});};
  const intact=await state();assert.equal(intact.enabled,true);assert.equal(intact.steps,24);
  const basinBefore=await basin();
  await shot('1-intact');
  assert.equal(await page.evaluate(()=>window.__GAME_API__.triggerShowcase()),true);
  await step(4);
  const warning=await state();assert.ok(warning.stressWarnings>0);
  await shot('2-warning');
  await step(36);
  const falling=await state();assert.ok(falling.collapsedComponents>0);assert.ok(falling.dynamicBodies>0);
  await shot('3-falling');
  await step(205);
  const settled=await state();assert.ok(settled.reRasterizedBodies>0);
  const basinAfter=await basin();
  assert.ok(basinAfter.mainDebris-basinBefore.mainDebris>900,'the main load landed inside the left basin');
  assert.equal(basinAfter.water,basinBefore.water,'the left-basin impact does not delete water');
  await shot('4-rasterized');
  assert.equal(await page.evaluate(()=>window.__GAME_API__.setLiquidReflections(false)),0);
  await present();
  await crop.screenshot({path:out+'/liquid-browser-off.png'});
  assert.equal(await page.evaluate(()=>window.__GAME_API__.setLiquidReflections(true)),24);
  await present();
  await crop.screenshot({path:out+'/liquid-browser-on.png'});
  assert.deepEqual(errors,[]);
  const renderer=await page.evaluate(()=>window.__DEBUG_METRICS__.graphics);
  assert.equal(renderer.hardwareAccelerated,false);
  await writeFile(out+'/browser-workshop.json',JSON.stringify({
    passed:true,renderer,states:{intact,warning,falling,settled},basinBefore,basinAfter,errors,
  },null,2)+'\n');
}finally {try{await browser?.close();}finally{await dev.close();}}
