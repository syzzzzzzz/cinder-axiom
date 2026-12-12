// Production entry-point acceptance, with no hardware-performance claims.
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('../', import.meta.url));
const dir = resolve(process.argv[2] ?? join(root, 'artifacts', '7c-browser'));
const report = { status: 'running', errors: [], results: {} };
await mkdir(dir,{recursive:true});
const persist = () => writeFile(join(dir,'browser-7c.json'),JSON.stringify(report,null,2)+'\n');
let server, browser, page;
try {
  server = await createServer({
    root, server:{host:'127.0.0.1',port:0,hmr:false}, logLevel:'error',
  });
  await server.listen();
  const software=process.env.MININOITA_SWIFTSHADER==='1';
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:[
    '--enable-webgl','--ignore-gpu-blocklist',...(software
      ? ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] : []),
  ]});
  page=await browser.newPage({viewport:{width:1360,height:930},acceptDownloads:true});
  page.on('pageerror',e=>report.errors.push(e.message));
  page.on('console',e=>{if(e.type()==='error')report.errors.push(e.text());});
  await page.goto('http://127.0.0.1:'+server.httpServer.address().port);
  await page.waitForFunction(()=>!!window.__GAME_API__?.getCounterfactualLab,null,{timeout:90000});
  const api=(name,...args)=>page.evaluate(([method,values])=>window.__GAME_API__[method](...values),[name,args]);
  const raf=(n=2)=>page.evaluate(count=>new Promise(done=>{
    const next=()=>{if(--count<=0)done();else requestAnimationFrame(next);};
    requestAnimationFrame(next);
  }),n);
  const screenshot=async name=>page.screenshot({path:join(dir,name),timeout:90000});
  report.graphics=await api('getRendererInfo');
  assert.equal(await page.locator('#world').getAttribute('data-renderer'),'WebGL2');
  if(software)assert.equal(report.graphics.hardwareAccelerated,false);
  await api('setLightingBackend','legacy');
  await page.locator('[data-page="counterfactual"]').click({force:true,timeout:60000});
  assert.equal(await page.locator('#cfMenuCases button').count(),4);
  await page.locator('[data-cf-case="18"]').click({force:true,timeout:60000});
  await raf();
  const start=await api('getCounterfactualLab');
  assert.equal(start.seed,'7B');assert.equal(start.preset,18);
  assert((await api('getState')).paused);
  await page.locator('#probeTool').click({force:true});
  const box=await page.locator('#world').boundingBox();
  // Same world-pixel camera conversion as the sandbox canvas in this landscape test.
  await page.mouse.click(box.x+box.width*134.5/480,box.y+box.height*130.5/270);
  const pin=(await api('getProbes'))[0];
  assert.deepEqual([pin.x,pin.y],[134,130]);
  await page.keyboard.down('Period');
  await page.keyboard.down('Period');
  await page.keyboard.up('Period');
  assert.equal((await api('getState')).ticks,1);
  assert.equal((await api('getProbes'))[0].samples.length,1);
  await raf(3);
  assert.equal((await api('getProbes'))[0].samples.length,1,'paused repaints must never produce duplicate ticks');
  await page.locator('#timeScale').selectOption('0.05',{force:true});
  assert.equal(await api('getTimeScale'),0.05);
  await page.locator('#timeScale').blur();
  await page.keyboard.press('BracketRight');
  assert.equal(await api('getTimeScale'),0.1);
  await api('setTimeScale',1);
  await api('stepTicks',47);
  const before=(await api('getProbes'))[0].samples.at(-1);
  assert.equal(before.tick,48);assert.equal(before.context.seed,'7B');
  assert(before.oxygen<28&&before.fuel>80);
  assert.equal((await api('getAtmosphereMetrics')).backdrafts,0);
  await api('triggerShowcase');
  await api('stepTicks',16);
  const vented=await api('getAtmosphereMetrics');
  assert.equal(vented.lastBackdraft.tick,51);

  await page.locator('#probePanelToggle').click({force:true});
  await raf(4);
  await page.waitForFunction(() => !document.querySelector('#probeCsv').disabled, null, {timeout:15000});
  const csvPending=page.waitForEvent('download',{timeout:45000});
  await page.locator('#probeCsv').click({timeout:45000});
  const csv=await csvPending;
  const data=await readFile(await csv.path(),'utf8');
  const expected=await api('exportProbeCSV');
  assert.equal(data.split('\r\n').length,expected.split('\r\n').length);
  assert.match(data,/oxygen_pct/);assert.match(data,/light_source_frame/);assert.match(data,/7B/);
  await writeFile(join(dir,'7c-vented-probe.csv'),data);
  await screenshot('7c-probe-dashboard.png');

  await page.locator('#cfRerun').click({force:true});
  const reset=(await api('getProbes'))[0];
  assert.equal((await api('getState')).ticks,0);
  assert.equal(reset.samples.length,0);
  assert.equal(reset.x,134);assert.notEqual(reset.generation,pin.generation);
  await api('stepTicks',64);
  const sealed=await api('getAtmosphereMetrics');
  const sealedTick=(await api('getProbes'))[0].samples.find(s=>s.tick===48);
  assert.deepEqual([sealedTick.oxygen,sealedTick.fuel],[before.oxygen,before.fuel]);
  assert.equal(sealed.backdrafts,0);assert.ok(sealed.steamBreaks>0);

  const atmo=page.locator('#cfFactors [data-factor="atmosphere"]');
  await atmo.uncheck({force:true,timeout:60000});
  assert.equal((await api('getAtmosphereMetrics')).enabled,false);
  assert.equal((await api('getState')).ticks,64,'hot switch preserves the live world and current tick');
  await page.locator('#cfRerun').click({force:true});
  await api('stepTicks',48);
  await api('triggerShowcase');
  await api('stepTicks',16);
  const disabled=await api('getAtmosphereMetrics');
  assert.equal(disabled.backdrafts,0);
  assert.equal((await api('getProbes'))[0].samples.at(-1).oxygen,null);
  await atmo.check({force:true,timeout:60000});

  const blast=page.locator('#cfFactors [data-factor="blastWind"]');
  await blast.uncheck({force:true,timeout:60000});
  await page.locator('#cfRerun').click({force:true});
  await page.locator('#cfPulseWind').click({force:true});
  await api('stepTicks',1);
  const off=await page.evaluate(()=>window.__MININOITA__.sim.airflow.pressureAt(60,210)>0.1);
  assert.equal(off,false);
  await blast.check({force:true,timeout:60000});
  await page.locator('#cfRerun').click({force:true});
  await page.locator('#cfPulseWind').click({force:true});
  await api('stepTicks',1);
  const on=await page.evaluate(()=>window.__MININOITA__.sim.airflow.pressureAt(60,210)>0.1);
  assert.equal(on,true);
  report.results.chambers={ventedAt48:before,vented,sealed,disabled,blastWind:{on,off}};
  console.log('Verified paired runs, CSV, fixed ticks, timing controls and independent pressure toggle.');
  await persist();

  const views=[];
  for (const mode of ['thermal','airflow','atmosphere','sdf','standard']) {
    await page.keyboard.press('F2');
    assert.equal(await page.locator('#world').getAttribute('data-science-view'),mode);
    views.push(mode);
    if(mode==='sdf'){await raf(2);await screenshot('7c-sdf.png');}
  }
  await api('stepTicks',2);
  await page.waitForFunction(()=>window.__GAME_API__.getProbes()[0]?.samples.some(s=>s.lux!==null),
    null,{timeout:90000});
  const photo=(await api('getProbes'))[0].samples.find(s=>s.lux!==null);
  assert.ok(photo.lightSourceFrame>=0&&photo.lightAvailableTick>=photo.tick);
  report.results.science={views,photo};
  console.log('Verified science overlays and framebuffer photometer.');
  await persist();

  const split=page.locator('#cfSplitOn');
  await split.check({force:true,timeout:60000});
  await page.locator('#cfSplitRange').fill('34');
  await raf(2);
  assert.equal((await api('getLightingState')).effective,'split');
  assert.equal((await api('getLightingState')).split,.34);
  await split.uncheck({force:true,timeout:60000});
  assert.equal((await api('getLightingState')).requested,'legacy');
  report.results.split={normalized:.34,restored:'legacy'};
  await page.setViewportSize({width:720,height:860});
  await raf();
  assert.equal(await page.locator('#cfMobileMount #cfPanel').count(),1);
  report.results.mobileDock=true;
  assert.deepEqual(report.errors,[]);
  report.status='passed';
} catch(e) {
  report.status='failed';report.failure=e.stack??String(e);
  if(page)report.lastState=await page.evaluate(()=>({
    state:window.__GAME_API__?.getState(),lab:window.__GAME_API__?.getCounterfactualLab(),
    attrs:document.querySelector('#world')?.dataset,
  })).catch(()=>null);
  throw e;
} finally {
  await persist();
  try{await browser?.close();}finally{await server?.close();}
}
