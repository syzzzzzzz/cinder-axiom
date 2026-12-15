// Run against a production build. On Windows this opens the installed Chrome and Edge with default ANGLE.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const fixture=process.argv.includes('--cloud-policy-fixture');
const output=process.argv.find((a,i)=>i>1&&!a.startsWith('--'))??'artifacts/p0-windows-smoke.json';
if(!fixture)assert.equal(process.platform,'win32','Actual D3D11 acceptance must run on Windows.');
const server=await preview({preview:{host:'127.0.0.1',port:0},logLevel:'error'});
const address='http://127.0.0.1:'+server.httpServer.address().port;
const rows=[];
let forcedRecovery=null;
try{
  for(const channel of fixture?['cloud']:['chrome','msedge']){
    const browser=await chromium.launch(fixture?{
      executablePath:process.env.CHROMIUM_PATH||undefined,
      args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'],
    }:{channel,headless:false});
    try{
      const page=await browser.newPage({viewport:{width:1050,height:760}});
      const errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      page.on('console',msg=>{
        if(/0x80004005|GL_CONTEXT_LOST_KHR|Error compiling dynamic pixel executable/i.test(msg.text()))
          errors.push(msg.text());
      });
      await page.addInitScript(({fixture})=>{
        window.verifierContextLosses=0;
        window.verifierIntentionalRetirements=0;
        document.addEventListener('webglcontextlost',event=>{
          if(event.target?.dataset?.benchmarkContextRetired==='true')window.verifierIntentionalRetirements++;
          else window.verifierContextLosses++;
        },true);
        if(!fixture)return;
        const get=WebGL2RenderingContext.prototype.getParameter;
        Object.defineProperty(navigator,'platform',{get:()=> 'Win32',configurable:true});
        WebGL2RenderingContext.prototype.getParameter=function(name){
          if(name===0x9246)return 'ANGLE (NVIDIA, NVIDIA GeForce RTX 2080 Ti, Direct3D11 vs_5_0 ps_5_0, D3D11)';
          return get.apply(this,arguments);
        };
      },{fixture});
      await page.goto(address+'/?skipBench=1',{waitUntil:'domcontentloaded'});
      await page.waitForFunction(()=>!!window.__GAME_API__?.getLightingState,null,{timeout:20000});
      const result=await page.evaluate(async()=>{
        const api=window.__GAME_API__;
        // Deliberately require RC and attempt game-path calibration; a Legacy-only startup isn't a pass.
        api.setLightingBackend('rc');
        const forced=await api.runBootBenchmark(true);
        for(let i=0;i<8;i++)await new Promise(requestAnimationFrame);
        await api.startRoguelike('LOCAL-QA-V220',{biomeId:'MINES'});
        api.setPaused(true);
        const stepped=api.stepTicks(12);
        for(let i=0;i<3;i++)await new Promise(requestAnimationFrame);
        return {graphics:api.getRendererInfo(),lighting:api.getLightingState(),forced,
          cached:api.getHardwareProfile(),losses:window.verifierContextLosses,
          intentionalCalibrationRetirements:window.verifierIntentionalRetirements,
          play:{mode:stepped.mode,ticks:stepped.ticks,width:stepped.worldWidth,height:stepped.worldHeight}};
      });
      assert.match(result.graphics?.unmaskedRenderer??'',/direct3d11|d3d11/i,'Not a validated D3D11 route.');
      assert.equal(result.lighting.effective,'rc');
      assert.equal(result.lighting.supported,true);
      if(result.forced){
        assert.equal(result.forced.timingSource,'gpu-query');
        assert.ok(result.forced.validGpuSamples>=10);
      }
      assert.equal(result.losses,0);
      assert.equal(result.play.mode,'ROGUELIKE');
      assert.ok(result.play.ticks>=12 && result.play.width===1600 && result.play.height===960);
      await page.setViewportSize({width:390,height:520});
      const cleanup=await page.evaluate(()=>{
        const api=window.__GAME_API__;
        api.loadPreset('STRUCTURE_WORKSHOP');api.setPaused(true);
        const button=document.getElementById('runLab');
        const visible=document.querySelector('.experiment').getBoundingClientRect().height>0
          && !button.hidden && button.getBoundingClientRect().width>0 && button.textContent==='切断承重柱';
        const debug=document.body.classList.contains('debug-open');
        document.getElementById('hubPause').click();
        const settings=document.querySelector('#hubPauseLayer .bc-settings');
        settings.open=true;
        const style=getComputedStyle(settings.querySelector('.bc-panel'));
        return {cutButtonVisibleWithoutF1:visible&&!debug,pauseInnerOverflow:style.overflowY,
          pauseInnerMaxHeight:style.maxHeight};
      });
      assert.equal(cleanup.cutButtonVisibleWithoutF1,true);
      assert.equal(cleanup.pauseInnerOverflow,'visible');
      assert.equal(cleanup.pauseInnerMaxHeight,'none');
      assert.deepEqual(errors,[]);
      const metadata=fixture?{...result,graphics:null,syntheticAdapter:result.graphics.unmaskedRenderer}:result;
      rows.push({channel,browserVersion:browser.version(),...metadata,cleanup,errors});
      if(fixture){
        await page.close();
        // Simulate a driver loss on real RC under cloud WebGL2, without faking the Windows adapter.
        const recovery=await browser.newPage({viewport:{width:840,height:640}});
        await recovery.goto(address+'/?skipBench=1',{waitUntil:'domcontentloaded'});
        await recovery.waitForFunction(()=>window.__GAME_API__?.getLightingState().supported===true);
        const repaired=await recovery.evaluate(async()=>{
          const api=window.__GAME_API__;
          api.setLightingBackend('rc');
          for(let i=0;i<2;i++)await new Promise(requestAnimationFrame);
          const canvas=document.getElementById('world'), gl=canvas.getContext('webgl2');
          const control=gl.getExtension('WEBGL_lose_context');
          if(!control)throw Error('WEBGL_lose_context unavailable');
          function event(name){
            return new Promise((resolve,reject)=>{
              const timer=setTimeout(()=>reject(Error('Did not observe '+name)),20000);
              canvas.addEventListener(name,()=>{clearTimeout(timer);resolve();},{once:true});
            });
          }
          const lost=event('webglcontextlost');control.loseContext();await lost;
          const down=api.getLightingState();
          // Wait until the loss dispatch and compositor turn have both completed.
          await new Promise(resolve=>setTimeout(resolve,300));
          const restored=event('webglcontextrestored');control.restoreContext();await restored;
          for(let i=0;i<4;i++)await new Promise(requestAnimationFrame);
          return {down,after:api.getLightingState(),sameGl:!gl.isContextLost(),graphics:api.getRendererInfo()};
        });
        assert.equal(repaired.down.effective,'lost');
        assert.equal(repaired.after.effective,'legacy');
        assert.equal(repaired.sameGl,true);
        forcedRecovery=repaired;
        await recovery.close();
      }
    } finally {await browser.close();}
  }
  const r={passed:true,actualWindowsD3D11:!fixture,fixture,rows,forcedRecovery};
  await mkdir(dirname(output),{recursive:true});
  await writeFile(output,JSON.stringify(r,null,2)+'\n');
  console.log(JSON.stringify(r));
} finally {await new Promise(resolve=>server.httpServer.close(resolve));}
