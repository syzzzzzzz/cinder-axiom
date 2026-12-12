// Inject the recorded first-submit error, then call resize before the browser dispatches a real loss.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const cloud=process.argv.includes('--cloud');
if(!cloud)assert.equal(process.platform,'win32','Use --cloud for software rendering.');
const output=process.argv.find((a,i)=>i>1&&!a.startsWith('--'))??'artifacts/rc-recovery.json';
const server=await createServer({server:{host:'127.0.0.1',port:0,hmr:false},logLevel:'error'});
const rows=[];
try {
  await server.listen();
  const url='http://127.0.0.1:'+server.httpServer.address().port+'/rc-resize-fixture.html';
  for(const channel of cloud?['cloud']:['chrome','msedge']){
    const browser=await chromium.launch(cloud?{
      executablePath:process.env.CHROMIUM_PATH||undefined,
      args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'],
    }:{channel,headless:false});
    try {
      for(const realLoss of [false,true]){
        const page=await browser.newPage(),errors=[];
        page.on('pageerror',error=>errors.push(error.message));
        await page.route(url,r=>r.fulfill({contentType:'text/html',body:'<title>RC resize recovery</title>'}));
        await page.goto(url);
        const row=await page.evaluate(async(realLoss)=>{
          const {WebGLRenderer}=await import('/src/render/WebGLRenderer.ts');
          const {LightField,lightOptions}=await import('/src/render/LightField.ts');
          const field=new LightField(null,null);
          field.resize(125,89);
          const canvas=document.createElement('canvas'),notice=document.createElement('p');
          canvas.width=125;canvas.height=89;document.body.append(canvas,notice);
          const renderer=new WebGLRenderer(canvas,field,notice),gl=canvas.getContext('webgl2');
          const control=gl.getExtension('WEBGL_lose_context');
          if(realLoss&&!control)throw Error('Missing WEBGL_lose_context');
          let allocations=0, observedLoss=0;
          const storage=gl.texStorage2D.bind(gl);
          gl.texStorage2D=(...args)=>{allocations++;storage(...args);};
          const original=gl.getError.bind(gl);
          let injected=0;
          gl.getError=()=>injected++===0?gl.INVALID_OPERATION:original();
          function waitEvent(name){
            return new Promise((resolve,reject)=>{
              const timer=setTimeout(()=>reject(Error('Missing '+name)),12000);
              canvas.addEventListener(name,()=>{clearTimeout(timer);resolve();},{once:true});
            });
          }
          canvas.addEventListener('webglcontextlost',()=>observedLoss++);
          renderer.backend='rc';
          renderer.draw(performance.now(),lightOptions);
          const flagsAtResize={driverLost:gl.isContextLost(),observedLoss,effective:renderer.effectiveBackend};
          const allocBefore=allocations;
          renderer.resize(142,101);
          const allocatedDuringResize=allocations-allocBefore;
          if(realLoss){
            const lost=waitEvent('webglcontextlost');control.loseContext();await lost;
            await new Promise(resolve=>setTimeout(resolve,300));
            const restored=waitEvent('webglcontextrestored');control.restoreContext();await restored;
          }
          for(let i=0;i<5;i++)await new Promise(requestAnimationFrame);
          renderer.draw(performance.now(),lightOptions);
          const result={realLoss,flagsAtResize,allocatedDuringResize,injected,observedLoss,
            recovered:renderer.effectiveBackend,dimensions:[field.width,field.height],healthy:!gl.isContextLost(),
            renderer:renderer.getRendererInfo(),postRecoveryError:original()};
          renderer.dispose();
          return result;
        },realLoss);
        assert.deepEqual(row.flagsAtResize,{driverLost:false,observedLoss:0,effective:'lost'});
        assert.equal(row.allocatedDuringResize,0);
        assert.equal(row.observedLoss,realLoss?1:0);
        assert.equal(row.healthy,true);assert.equal(row.postRecoveryError,0);
        assert.equal(row.recovered,'legacy');assert.deepEqual(row.dimensions,[142,101]);
        if(!cloud)assert.match(row.renderer.unmaskedRenderer??'',/direct3d11|d3d11/i);
        assert.deepEqual(errors,[]);
        rows.push({channel,...row,errors});
        await page.close();
      }
    } finally {await browser.close();}
  }
} finally {await server.close();}
await mkdir(dirname(output),{recursive:true});
await writeFile(output,JSON.stringify({passed:true,injectedRecoveryOnly:true,rows},null,2)+'\n');
console.log('Immediate resize deferred; both event and no-event recovery lanes passed.');
