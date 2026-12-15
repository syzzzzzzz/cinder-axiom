// Exercises actual roguelike entry and a stationary player at 60 Hz fixed ticks. Not an FPS test.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
const output=process.argv.find((a,i)=>i>1&&!a.startsWith('--'))??'artifacts/roguelike-rest.json';
const enforce=process.argv.includes('--require-sleep');
const traceWake=process.argv.includes('--trace-wakes');
const server=await preview({preview:{host:'127.0.0.1',port:0},logLevel:'error'});
let browser;
try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:[
    '--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader',
  ]});
  const page=await browser.newPage({viewport:{width:1000,height:720}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/?skipBench=1',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>!!window.__GAME_API__?.startRoguelike);
  const result=await page.evaluate(async (traceWake)=>{
    const api=window.__GAME_API__,sim=window.__MININOITA__.sim;
    api.setAdaptiveQuality('highest');
    api.setLightingBackend('legacy');
    const before=await api.startRoguelike('LOCAL-QA-V220',{biomeId:'MINES'});
    api.setPaused(true);
    const samples=[];
    for(let t=0;t<360;t++){
      if(t<240){api.stepTicks(1);continue;}
      const s=api.stepTicks(1);
      const p=api.getPerformanceState();
      samples.push({tick:s.ticks,player:s.player,sleep:p.sleepingChunkRatio,fields:p.fieldCadence,
        thermal:sim.phaseMs.thermal,awake:p.activeChunks,visited:sim.thermal.visitedCells??null});
    }
    const wakes={};
    if(traceWake){
      const chunks=sim.chunks;
      for(const name of ['wakePixel','wakeRect','wakeFootprint']){
        if(typeof chunks[name]!=='function')continue;
        const original=chunks[name];
        chunks[name]=function(...args){
          const src=String(new Error().stack).split('\n').slice(2,7).join('\n');
          const impact=wakes[name+' '+src]??={calls:0,footprints:[]};
          impact.calls++;
          if(impact.footprints.length<4096)impact.footprints.push(args);
          return original.apply(this,args);
        };
      }
      api.stepTicks(1);
    }
    const times=samples.map(x=>x.thermal).sort((a,b)=>a-b);
    return {before,samples,wakes,thermalP50Ms:times[59],thermalP95Ms:times[113],renderer:api.getRendererInfo()};
  },traceWake);
  const fiveSeconds=result.samples.find(x=>x.tick-result.before.ticks===300)??null;
  const final=result.samples.at(-1);
  const passed=!!fiveSeconds && fiveSeconds.sleep>=.9 && final.sleep>=.9 && !errors.length;
  await mkdir(dirname(output),{recursive:true});
  await writeFile(output,JSON.stringify({passed,fiveSeconds,final,...result,errors},null,2)+'\n');
  console.log(JSON.stringify({passed,fiveSeconds,final,thermalP50Ms:result.thermalP50Ms,errors}));
  if(enforce)assert.ok(passed,'The actual dormant roguelike gate was not met.');
}finally{try{await browser?.close();}finally{await new Promise(resolve=>server.httpServer.close(resolve));}}
