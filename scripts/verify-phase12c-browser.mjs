import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { mkdir,readFile,writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

const dest=process.argv[2]??'artifacts/phase12c/browser.json';
// Slow software CI can exercise persisted controls with a prior genuine measurement on this same renderer.
const previous=process.argv[3]?JSON.parse(await readFile(process.argv[3],'utf8')).measured:null;
// Exercise the production bundles so Vite on-demand transforms do not land in the timed workload.
const server=await preview({preview:{host:'127.0.0.1',port:0},logLevel:'error'});
let browser;
try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:[
    '--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader',
  ]});
  const url='http://127.0.0.1:'+server.httpServer.address().port;
  const errors=[];
  const context=await browser.newContext({viewport:{width:1200,height:850}});
  const interactive=()=>{
    Object.defineProperty(navigator,'webdriver',{get:()=>false,configurable:true});
    const ua=navigator.userAgent.replace('HeadlessChrome','Chrome');
    Object.defineProperty(navigator,'userAgent',{get:()=>ua,configurable:true});
    if(new URLSearchParams(location.search).has('qaManual'))localStorage.setItem('mininoita_hw_manual_v1','HIGH');
    window.finishes=[];
    // Prevent unrelated full-screen draws from starving SwiftShader and CDP between UI checks.
    // The independent calibration canvas still renders every actual RC/SSR GPU pass.
    const draw=WebGL2RenderingContext.prototype.drawArrays;
    WebGL2RenderingContext.prototype.drawArrays=function(...args){
      if(this.canvas.id!=='world')return draw.apply(this,args);
    };
    const original=WebGL2RenderingContext.prototype.finish;
    WebGL2RenderingContext.prototype.finish=function(){
      window.finishes.push(this.canvas.id||'calibration');
      return original.call(this);
    };
  };
  await context.addInitScript(interactive);
  const page=await context.newPage();
  page.setDefaultNavigationTimeout(20000);
  page.setDefaultTimeout(8500);
  page.on('pageerror',e=>errors.push(e.message));
  if(previous){
    await context.addInitScript(profile=>{
      if(new URLSearchParams(location.search).has('qaManual'))
        localStorage.setItem('mininoita_hw_profile_v1',JSON.stringify(profile));
    },previous.profile);
  }
  await page.goto(url+'/?qaManual=1',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>!!window.__GAME_API__?.runBootBenchmark);
  const dialog=page.getByRole('dialog',{name:'地层观测仪'});
  const menu=page.locator('.hub-console .bc-settings');
  await page.waitForFunction(()=>!!window.__GAME_API__.getHardwareProfile(),null,{timeout:12000}).catch(async e=>{
    const state=await page.evaluate(()=>({output:document.querySelector('.bc-settings output')?.textContent,
      manual:window.__GAME_API__.getPerformanceState().manualQuality,agent:navigator.userAgent,
      webdriver:navigator.webdriver}));
    throw Error(JSON.stringify(state),{cause:e});
  });
  const measured=await page.evaluate(()=>{
    const api=window.__GAME_API__,p=api.getHardwareProfile();
    return {profile:p,wallMs:p.calibrationDurationMs,gl:api.getRendererInfo(),state:api.getPerformanceState()};
  });
  const p=measured.profile;
  console.log(previous?'Previously measured score':'Boot complete',JSON.stringify(measured));
  assert.ok(measured.wallMs>=970&&measured.wallMs<=1600,JSON.stringify(measured));
  assert.deepEqual([p.cpuSamples,p.frameSamples],[20,20]);
  assert.equal(p.manualLocked,true);
  assert.equal(p.manualTier,'HIGH');
  assert.equal(p.isSoftwareRenderer,true);
  assert.equal(p.grade,'D');assert.equal(p.tier,'LOW');
  if(p.timingSource==='raf-proxy'){
    assert.equal(p.gpuP75Ms,null);assert.ok(p.renderProxyP75Ms>0);
  }else{
    assert.equal(p.validGpuSamples,20);
    assert.ok(p.gpuP75Ms>0);
  }
  await dialog.waitFor({state:'hidden'});

  console.log('Reopening persisted profile');
  await page.goto(url,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>!!window.__GAME_API__?.getHardwareProfile());
  const cached=await page.evaluate(async()=>({
    get:window.__GAME_API__.getHardwareProfile(), second:await window.__GAME_API__.runBootBenchmark(false),
  }));
  assert.equal(cached.get.timestamp,p.timestamp);assert.deepEqual(cached.get,cached.second);
  assert.equal(await dialog.isVisible(),false);
  console.log('Cache hit');
  await menu.locator('summary').click();
  await page.evaluate(()=>{
    Object.defineProperty(navigator,'clipboard',{get:()=>undefined,configurable:true});
    document.execCommand=()=>false;
  });
  await menu.getByRole('button',{name:'复制跑分战报'}).click();
  const clipboard=menu.getByRole('textbox',{name:'跑分战报文本'});
  assert.match(await clipboard.inputValue(),/MiniNoita 硬件标定.*档位: HIGH/);
  await menu.getByRole('button',{name:'恢复自动推荐'}).click();
  assert.equal(await page.evaluate(()=>window.__GAME_API__.getHardwareProfile().manualLocked),false);
  await page.evaluate(async ()=>{
    const api=window.__GAME_API__;
    await api.startRoguelike('GRAMMAR-BLIND-9',{biomeId:'MINES'});
    // Open pause before the expensive first full-world software frame can monopolize the GPU process.
    document.getElementById('hubPause').click();
    document.querySelector('#hubPauseLayer .bc-settings summary').click();
  });
  const pause=page.locator('#hubPauseLayer .bc-settings');
  assert.equal(await pause.isVisible(),true);
  const effective=[];
  for(const tier of ['ULTRA','HIGH','BALANCED','LOW']){
    await pause.locator('select').evaluate((select,value)=>{
      select.value=value;select.dispatchEvent(new Event('change',{bubbles:true}));
    },tier);
    const s=await page.evaluate(()=>window.__GAME_API__.getPerformanceState());
    effective.push(s);
    assert.equal(s.effectiveQuality,tier);
    assert.equal(s.manualQuality,tier);
  }
  assert.deepEqual(effective.map(s=>[s.fieldCadence,s.reflectionSteps,s.rigidBudget]),[
    [1,24,32],[1,8,20],[2,0,12],[2,0,6],
  ]);
  assert.deepEqual(await page.evaluate(()=>window.finishes),[]);
  console.log('Live quality matrix verified');
  await context.close();

  const skipContext=await browser.newContext();
  await skipContext.addInitScript(interactive);
  const skipped=await skipContext.newPage();
  await skipped.goto(url+'/?skipBench=1');
  await skipped.waitForFunction(()=>!!window.__GAME_API__?.runBootBenchmark);
  assert.equal(await skipped.getByRole('dialog',{name:'地层观测仪'}).isVisible(),false);
  assert.equal(await skipped.evaluate(()=>window.__GAME_API__.getHardwareProfile()),null);
  await skipContext.close();

  console.log('URL skip verified');
  const ci=await browser.newPage();
  await ci.goto(url);
  await ci.waitForFunction(()=>!!window.__GAME_API__?.runBootBenchmark);
  assert.equal(await ci.getByRole('dialog',{name:'地层观测仪'}).isVisible(),false);
  assert.equal(await ci.evaluate(()=>window.__GAME_API__.getHardwareProfile()),null);
  await ci.close();

  console.log('Headless skip verified');
  const abandoned=await browser.newContext({viewport:{width:900,height:700}});
  await abandoned.addInitScript(interactive);
  const fresh=await abandoned.newPage();
  fresh.on('pageerror',e=>errors.push(e.message));
  await fresh.goto(url,{waitUntil:'domcontentloaded'});
  const early=fresh.getByRole('dialog',{name:'地层观测仪'});
  await early.getByRole('button',{name:'跳过',exact:true}).evaluate(button=>button.click());
  await early.waitFor({state:'hidden'});
  assert.equal(await fresh.evaluate(()=>localStorage.getItem('mininoita_hw_profile_v1')),null);
  assert.deepEqual(errors,[]);
  await mkdir(dirname(dest),{recursive:true});
  await writeFile(dest,JSON.stringify({passed:true,measured,measurementReplayedFromPriorLiveRun:!!previous,
    loadedCache:true,manualSurvivesCalibration:true,querySkip:true,headlessSkip:true,
    effective,skipUncached:true,errors},null,2)+'\n');
  console.log(JSON.stringify({wallMs:measured.wallMs,source:p.timingSource,gpuSamples:p.validGpuSamples,
    gpuP75Ms:p.gpuP75Ms,proxyP75Ms:p.renderProxyP75Ms,cpuP75Ms:p.cpuP75Ms,grade:p.grade}));
}finally {try{await browser?.close();}finally{await new Promise(resolve=>server.httpServer.close(resolve));}}
