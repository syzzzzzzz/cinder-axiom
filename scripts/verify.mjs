// Run against this checkout only. Dependencies: npm ci; npx playwright-core install chromium.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { writeFile, mkdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import os from 'node:os';
import { createHash } from 'node:crypto';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('../', import.meta.url));
const dir = path.join(root,'artifacts');
await mkdir(dir,{recursive:true});
const report = { schemaVersion:1, started:new Date().toISOString(), status:'running', consoleErrors:[],
  pageErrors:[], screenshots:[], scenes:{}, environment:{platform:os.platform(), arch:os.arch(),
    cpu:os.cpus()[0]?.model, logicalCPUs:os.availableParallelism(), viewport:{width:1440,height:900}},
  method:'120 foreground requestAnimationFrame intervals per scene after 8 warmup frames. CPU phases are per displayed frame, renderMs is submission time, not GPU execution time. Fixed ticks are used only to stage images.' };
const save=()=>writeFile(path.join(dir,'engine-benchmark-report.json'),JSON.stringify(report,null,2)+'\n');
const hashes = b=>createHash('sha256').update(b).digest('hex');
let browser,server,page;
const api=(fn,...args)=>page.evaluate(([fn,args])=>window.__GAME_API__[fn](...args),[fn,args]);
const raf=n=>page.evaluate(n=>new Promise(done=>{function f(){if(--n<=0)done();else requestAnimationFrame(f)}requestAnimationFrame(f)}),n);
const mode=async n=>{await page.locator('#lightMode').selectOption(String(n),{force:true});await raf(2)};
async function shot(name,extra={}) {
  await raf(2);
  assert.equal(await page.locator('#world').getAttribute('data-renderer'),'WebGL2');
  const data=await page.screenshot({path:path.join(dir,name),timeout:90000});
  report.screenshots.push({name,sha256:hashes(data),state:await api('getState'),lighting:await api('getLightingState'),...extra});
  console.log('captured',name);await save();
}
async function sample(id,key,backend='rc') {
  await api('loadPreset',id);await mode(0);assert.equal((await api('setLightingBackend',backend)).effective,backend);
  const initial=await api('getState');if(id===15)assert(initial.showcase.activeMobilePixels>=100000);
  await api('setPaused',false);await raf(8);
  const {durations,profile,ticks}=await page.evaluate(async()=>{
    const a=window.__GAME_API__;a.resetProfiler();const ticks0=window.__MININOITA__.sim.ticks;
    const durations=[];let last,hidden=false;await new Promise(resolve=>{function f(t){
      hidden ||= document.visibilityState!=='visible';if(last!==undefined)durations.push(t-last);last=t;
      if(durations.length===120)resolve();else requestAnimationFrame(f)
    }requestAnimationFrame(f)});
    if(hidden)throw Error('Benchmark tab lost foreground visibility');
    const profile=a.getProfiler(), ticks=window.__MININOITA__.sim.ticks-ticks0;a.setPaused(true);
    return {durations,profile,ticks};
  });
  assert(ticks>0 && profile.frameCount===120 && durations.every(n=>n>0) && profile.backend===backend,
    JSON.stringify({ticks,profile}));
  const sorted=[...durations].sort((a,b)=>a-b);
  report.scenes[key]={visibility:'visible throughout all sampled frames', requestedBackend:backend, audio:await page.evaluate(()=>window.__DEBUG_METRICS__.audio), initialActiveMobilePixels:initial.showcase.activeMobilePixels, ticks,
    sampleCount:durations.length,rafFrameMs:durations,frameP95Ms:sorted[113],frameP99Ms:sorted[118],
    simMs:profile.caMs, simulationTotalMs:profile.caMs+profile.thermalMs+profile.airflowMs,
    endActiveMobilePixels:(await api('getState')).showcase.activeMobilePixels, thermalMs:profile.thermalMs,
    airflowMs:profile.airflowMs, renderMs:profile.renderMs,profiler:profile};
  console.log('benchmarked',key,profile.p99Ms);await save();
}
try{
  const hygiene=createRequire(import.meta.url)('./lint-hygiene.cjs').checkHygiene(root);
  report.hygiene=hygiene;
  const unit=spawnSync(process.env.npm_execpath?process.execPath:'npm',process.env.npm_execpath?[process.env.npm_execpath,'test']:['test'],{cwd:root,encoding:'utf8',maxBuffer:20e6});
  const out=(unit.stdout||'')+(unit.stderr||'');await writeFile(path.join(dir,'engine-unit-tests.txt'),out);
  report.unitTests={exitCode:unit.status,passed:Number(out.match(/(?:#|ℹ) pass (\d+)/)?.[1]||0),log:'engine-unit-tests.txt'};
  assert(unit.status===0&&report.unitTests.passed>0,'unit tests failed; see engine-unit-tests.txt');
  assert.deepEqual(hygiene.limits,[]);await save();
  server=await createServer({root,server:{host:'127.0.0.1',port:0,hmr:false},logLevel:'error'});
  await server.listen(); const address=server.httpServer.address();
  const software=process.env.MININOITA_SWIFTSHADER==='1';
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,
    args:['--enable-webgl','--ignore-gpu-blocklist',...(software?['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']:[])]});
  page=await browser.newPage({viewport:report.environment.viewport,deviceScaleFactor:1});
  page.on('pageerror',e=>report.pageErrors.push(String(e.stack||e)));
  page.on('console',m=>{if(m.type()==='error')report.consoleErrors.push(m.text())});
  await page.goto('http://127.0.0.1:'+address.port);
  await page.waitForFunction(()=>!!window.__GAME_API__,null,{timeout:60000});
  report.environment.browser=browser.version();report.environment.devicePixelRatio=await page.evaluate(()=>devicePixelRatio);
  report.environment.graphics=await page.evaluate(()=>{
    const gl=document.querySelector('#world').getContext('webgl2');if(!gl)throw Error('Real WebGL2 required');
    const debug=gl.getExtension('WEBGL_debug_renderer_info');return {renderer:gl.getParameter(debug?.UNMASKED_RENDERER_WEBGL??gl.RENDERER),
      vendor:gl.getParameter(debug?.UNMASKED_VENDOR_WEBGL??gl.VENDOR),version:gl.getParameter(gl.VERSION),
      floatColorBuffer:!!gl.getExtension('EXT_color_buffer_float')};
  });
  assert(report.environment.graphics.floatColorBuffer);
  assert.equal((await api('setLightingBackend','rc')).effective,'rc');
  report.rcInitialized=true;
  await page.evaluate(()=>document.fonts.ready);await shot('01_main_menu.png');
  await page.keyboard.press('Shift'); // Trusted gesture unlocks the game's real Web Audio graph.
  await page.waitForFunction(()=>window.__DEBUG_METRICS__.audio.state==='running',null,{timeout:10000});
  await api('loadPreset',12);await mode(3);
  assert.equal((await api('stepTicks',240)).showcase.age,240);
  assert.equal(await page.locator('#world').getAttribute('data-science-view'),'thermal');
  await shot('02_thermal_conduction_ir.png');
  await api('loadPreset',13);await mode(4);assert(await api('triggerShowcase'));await api('stepTicks',178);
  assert.equal(await page.locator('#world').getAttribute('data-science-view'),'airflow');
  const wind=await page.evaluate(()=>{const f=window.__MININOITA__.sim.airflow;let maxSpeed=0,maxPressure=0;
    for(let i=0;i<f.vx.length;i++){maxSpeed=Math.max(maxSpeed,Math.hypot(f.vx[i],f.vy[i]));maxPressure=Math.max(maxPressure,Math.abs(f.pressure[i]));}
    return {fieldWidth:f.width,fieldHeight:f.height,maxSpeed,maxPressure};});
  assert(wind.maxSpeed>0&&wind.maxPressure>0,JSON.stringify(wind));
  await shot('03_airflow_vortex_overlay.png',{wind});
  await api('loadPreset',14);await mode(0);await api('triggerShowcase');await api('stepTicks',22);
  assert.equal((await api('setLightingBackend','split')).effective,'split');
  await api('setLightingSplit',0.5);assert(await page.locator('#rcGrip').isVisible());
  await shot('04_rc_vs_legacy_split.png');
  await api('setLightingBackend','rc');await api('startRoguelike','6D-review');await api('jumpToDepth',6,'FROZEN_VAULT',[]);
  const breach=await page.evaluate(()=>{
    const a=window.__GAME_API__,w=window.__MININOITA__.sim.world,spot=a.getState().location;
    function count(){let ice=0,runoff=0;for(let y=spot.aimY-2;y<=spot.aimY+65;y++)for(let x=spot.aimX-18;x<=spot.aimX+18;x++){
      const m=w.mat[y*w.width+x];if(y<=spot.aimY+1&&m===18)ice++;
      if(y>=spot.aimY+5&&(m===5||m===3))runoff++;
    }return {ice,runoff}}
    a.setPaused(true);const before=count();if(!a.triggerBreachDemo())throw Error('fireball rejected');a.setPaused(true);
    let after=before,ticks=0;for(;ticks<150;){a.stepTicks(4);ticks+=4;after=count();if(before.ice>after.ice&&after.runoff>before.runoff+28)break;}
    return {before,after,ticks,spot};
  });
  assert(breach.before.ice>breach.after.ice&&breach.after.runoff>breach.before.runoff+28,JSON.stringify(breach));
  await shot('05_roguelike_abyss_breach.png',{breach});
  report.puzzles=await api('verifyAllPuzzles');assert(report.puzzles.passed&&report.puzzles.results.length===8);
  await page.evaluate(()=>{const a=window.__GAME_API__;a.loadPuzzle(8);if(!a.demoPuzzle())throw Error('puzzle replay rejected');a.setPaused(true);a.stepTicks(440-a.getState().puzzleState.ticks)});
  const ps=(await api('getState')).puzzleState;assert(ps.level===8&&ps.ticks===440,JSON.stringify(ps));
  await shot('06_puzzle_all_verified.png',{verified:8});
  await api('loadPreset',15);await mode(0);
  const initial=await api('getState');assert(initial.showcase.activeMobilePixels>=100000,JSON.stringify(initial));
  await api('toggleDebugBar',false);await page.keyboard.press('F1');await api('resetProfiler');await api('setPaused',false);await raf(48);
  assert(await page.locator('#profilerHUD').isVisible());await shot('07_stress_benchmark_profiler.png',{initialActiveMobilePixels:initial.showcase.activeMobilePixels});
  await api('toggleDebugBar',false);
  for(const [id,key] of [[12,'thermal'],[13,'wind'],[14,'cathedral'],[15,'stress']]) await sample(id,key);
  await sample(14,'cathedralLegacy','legacy');
  assert.deepEqual(report.pageErrors,[]);assert.deepEqual(report.consoleErrors,[]);
  report.status='passed';
}catch(error){report.status='failed';report.failure=String(error.stack||error);console.error(report.failure);process.exitCode=1}
finally{report.finished=new Date().toISOString();await save();await browser?.close();await server?.close()}
