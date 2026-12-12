// Run the production renderer on a fixed optics bench. No fake CPU light or thermal target.
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
const dev = await createServer({logLevel:'error',server:{host:'127.0.0.1',port:0,hmr:false}});
let browser;
try {
  await dev.listen();
  const url='http://127.0.0.1:'+dev.httpServer.address().port+'/v23-optics-fixture.html';
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:[
    '--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const page=await browser.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route(url,r=>r.fulfill({contentType:'text/html',body:'<!DOCTYPE html><title>RC absorption</title>'}));
  await page.goto(url);
  const result=await page.evaluate(async()=>{
    const M=await import('/src/core/materials.ts');
    const {SimulationEngine}=await import('/src/core/SimulationEngine.ts');
    const {LightField}=await import('/src/render/LightField.ts');
    const {WebGLRenderer}=await import('/src/render/WebGLRenderer.ts');
    const W=96,H=64,s=new SimulationEngine(W,H),w=s.world,c=document.createElement('canvas');
    c.width=W;c.height=H;document.body.append(c);
    const field=new LightField(w,s.particles);field.resize(W,H);
    const renderer=new WebGLRenderer(c,field,document.createElement('p')),gl=c.getContext('webgl2');
    renderer.backend='rc';
    const info=renderer.getRendererInfo(),opts={mode:0,ambient:.35,rays:24,heat:false};
    if(renderer.effectiveBackend!=='rc')throw Error('RC unavailable: '+renderer.rcBlockReason);
    let losses=0; c.addEventListener('webglcontextlost',()=>losses++);
    const temp=(x,y)=>w.temp[y*W+x]+w.tempFraction[y*W+x];
    const draw=lit=>{
      field.refresh();if(lit)field.point(25,27,255,225,178,78);
      renderer.upload();renderer.draw(0,opts);
    };
    // Isolate external optical work from conduction/gravity: advance the game tick clock, not wall time.
    const next=()=>new Promise(resolve=>requestAnimationFrame(resolve));
    const advance=async(n,epoch=1)=>{
      for(let i=0;i<n;i++){
        s.ticks++;renderer.sampleCarbon(s,epoch,true);await next();
        // Slow software drivers must not make the isolated experiment advance simulated time ahead of a ticket.
        const info=renderer.optics.carbon.stats;
        if(!info||renderer.effectiveBackend==='legacy')continue;
        const t=performance.now();
        while(info.accepted+info.discarded<info.submitted && performance.now()-t<6000){
          renderer.sampleCarbon(s,epoch,true);await next();
        }
      }
    };
    draw(false);await advance(3);
    const untouched=renderer.optics.carbon.stats;
    for(let y=0;y<H;y++)w.set(48,y,M.STONE);
    w.set(32,26,M.CARBON_BLACK);w.set(59,26,M.CARBON_BLACK);
    draw(false);await advance(9);
    const dark=temp(32,26),darkEnergy=renderer.optics.carbon.stats.energy;
    draw(true);await advance(12);
    const warm=temp(32,26),shielded=temp(59,26);
    await advance(9);const continued=temp(32,26);
    // Same tick, same coordinate, same material ID, but a different physical placement.
    s.ticks+=3;renderer.sampleCarbon(s,1,true);
    w.set(32,26,M.AIR);w.set(32,26,M.CARBON_BLACK);
    for(let i=0;i<50;i++){renderer.sampleCarbon(s,1,true);await next();}
    const repainted=temp(32,26);
    renderer.backend='legacy';renderer.draw(0,opts);const beforeLegacy=temp(32,26);await advance(6);
    const legacyDelta=temp(32,26)-beforeLegacy;
    renderer.backend='rc';draw(true);
    s.ticks++;renderer.sampleCarbon(s,1,true); // PBO holds a valid positive sample.
    w.set(32,26,M.CARBON_BLACK);renderer.invalidate();draw(false);
    await advance(8,2);
    const resetTemp=temp(32,26),meter={...renderer.optics.carbon.stats};
    const pixels=()=>{const a=new Uint8Array(W*H*4);gl.readPixels(0,0,W,H,gl.RGBA,gl.UNSIGNED_BYTE,a);return a;};
    w.clear();
    for(let y=38;y<59;y++)for(let x=8;x<88;x++)w.set(x,y,M.MERCURY);
    const mercury=()=>{field.refresh();field.point(40,32,200,225,255,32);renderer.upload();
      renderer.reflectionsEnabled=false;renderer.draw(0,opts);const off=pixels();
      renderer.reflectionsEnabled=true;renderer.draw(0,opts);const on=pixels();
      let max=0,surfaceOnly=0;
      for(let y=0;y<H;y++)for(let x=0;x<W;x++)for(let k=0;k<3;k++){
        const i=4*((H-1-y)*W+x)+k,d=Math.abs(on[i]-off[i]);
        if(w.mat[y*W+x]===M.MERCURY)max=Math.max(max,d);else surfaceOnly=Math.max(surfaceOnly,d);
      }
      return {max,surfaceOnly,hasReflectors:field.hasReflectors};
    };
    // No indirect history accumulation between off/on measurements.
    renderer.multiBounceGI=false;const ssr=mercury(),lastError=gl.getError();
    renderer.dispose();
    return {info,untouched,dark,darkEnergy,warm,continued,shielded,repainted,legacyDelta,resetTemp,meter,ssr,lastError,losses};
  });
  console.log(JSON.stringify(result));
  assert.equal(result.repainted,20);
  assert.equal(result.untouched,null);assert.equal(result.dark,20);assert.equal(result.darkEnergy,0);
  assert.ok(result.warm>20.1);assert.ok(result.continued>result.warm);assert.equal(result.shielded,20);
  assert.equal(result.legacyDelta,0);assert.equal(result.resetTemp,20);assert.ok(result.meter.discarded>=1);
  assert.ok(result.ssr.max>3);assert.equal(result.ssr.surfaceOnly,0);assert.equal(result.ssr.hasReflectors,true);
  assert.equal(result.lastError,0);assert.equal(result.losses,0);assert.deepEqual(errors,[]);
  await writeFile(process.argv[2]??'artifacts/v23-carbon-mercury.json',JSON.stringify({...result,errors},null,2)+'\n');
  console.log(result);
} finally {await browser?.close();await dev.close();}
