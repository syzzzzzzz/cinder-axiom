// Actual software WebGL2 discovery in the live, authored 90-degree laboratory corner.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const dir=resolve(process.argv[2]??'artifacts/phase-10a');
await mkdir(dir,{recursive:true});
const s=await createServer({logLevel:'error',server:{host:'127.0.0.1',port:0,hmr:false}});
const report={status:'running',errors:[]};
let b;
try{
 await s.listen();
 b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:[
   '--enable-webgl','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader',
 ]});
 const p=await b.newPage({viewport:{width:1360,height:900}});
 p.on('pageerror',e=>report.errors.push(e.message));
 await p.goto('http://127.0.0.1:'+s.httpServer.address().port);
 await p.waitForFunction(()=>typeof window.__GAME_API__?.getCompendium==='function',null,{timeout:60000});
 await p.evaluate(()=>{
   const a=window.__GAME_API__;a.openCounterfactualLab(17,'7B');
   a.setLightingBackend('rc');a.setMultiBounceGI(false);a.stepTicks(1);
 });
 assert.equal(await p.evaluate(()=>Boolean(window.__GAME_API__.getCompendium().unlocked.L05)),false);
 await p.evaluate(()=>{const a=window.__GAME_API__;a.setMultiBounceGI(true);a.stepTicks(1);});
 await p.waitForFunction(()=>!!window.__GAME_API__.getCompendium().unlocked.L05,null,{timeout:90000});
 report.discovery=await p.evaluate(()=>window.__GAME_API__.getCompendium().unlocked.L05);
 report.graphics=await p.evaluate(()=>window.__GAME_API__.getRendererInfo());
 assert.equal(report.graphics.hardwareAccelerated,false);
 assert.deepEqual(report.errors,[]);
 report.status='passed';
}catch(e){report.status='failed';report.failure=String(e);throw e;}
finally{
 await writeFile(join(dir,'light-discoveries.json'),JSON.stringify(report,null,2)+'\n');
 try{await b?.close();}finally{await s.close();}
}
