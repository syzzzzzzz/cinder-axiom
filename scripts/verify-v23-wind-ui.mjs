// Public path smoke test. First build the production client, then set CHROMIUM_PATH when needed.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const outDir = process.env.WIND_BUILD_DIR || 'dist';
const dir = resolve(process.env.WIND_EVIDENCE_DIR || 'artifacts');
const server = await preview({ build: { outDir }, preview: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
let browser;
try {
  const software = process.env.MININOITA_SWIFTSHADER === '1';
  browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH || undefined,
    args: software ? ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] : []});
  const page = await browser.newPage({viewport:{width:1360,height:900},deviceScaleFactor:1});
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/?skipBench=1');
  await page.locator('[data-page="sandbox"]').click();
  await page.getByRole('button', {name:/拟真风洞实验室/}).click();
  const loc = s => page.locator(s);
  await loc('#windPlace').waitFor();
  assert.equal(await loc('body.debug-open').count(), 0);
  assert.equal(await loc('#runLab').isVisible(), true);
  assert.equal(await loc('#windArrows').isChecked(), false);
  assert.equal(await loc('#windPressure').isChecked(), false);
  assert.equal(await page.evaluate(()=>window.__MININOITA__.sim.airflow.devices.active),7);
  await loc('#runLab').click();
  await page.waitForFunction(()=>window.__MININOITA__.sim.ticks>0);
  await page.evaluate(()=>window.__GAME_API__.setPaused(true));
  await loc('#windSection').selectOption('wing');
  const offCenter = await page.evaluate(()=>{
    const w=window.__MININOITA__.sim.world; return w.mat[130*w.width+220];
  });
  assert(offCenter>0);
  await loc('#windSection').selectOption('venturi');
  const result = await page.evaluate(()=>{
    const api=window.__GAME_API__, {airflow:f}=window.__MININOITA__.sim;
    api.stepTicks(150);
    const tap = x=>({speed:Math.hypot(f.velocityX(x,132),f.velocityY(x,132)), pressure:f.staticPressureAt(x,132)});
    return { upstream:tap(130), throat:tap(235), tracers:f.tracers.active };
  });
  assert(result.tracers > 0 && result.throat.speed > result.upstream.speed && result.throat.pressure < result.upstream.pressure,
    JSON.stringify(result));
  await loc('#windArrows').check();
  assert.equal(await loc('#windPressure').isChecked(),false);
  await loc('#windPressure').check();
  await loc('#windArrows').uncheck();
  assert.equal(await loc('#windPressure').isChecked(),true);
  await loc('#windArrows').check();
  const pixel = await loc('#windFieldOverlay').evaluate(c=>{
    const b=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
    let n=0; for(let i=3;i<b.length;i+=4)if(b[i])n++;
    return n;
  });
  assert(pixel>1000);
  await mkdir(dir,{recursive:true});
  await page.screenshot({path:resolve(dir,'v23-wind-tunnel.png')});
  await loc('#windSlot').selectOption('-1'); await loc('#windKind').selectOption('suction');
  await loc('#windPower').selectOption('1'); await loc('#windTemp').selectOption('cold');
  await loc('#windPlace').click();
  const canvas=loc('#world'); await canvas.scrollIntoViewIfNeeded();
  const b=await canvas.boundingBox();
  const p=(x,y)=>[b.x+(x+.5)*b.width/480,b.y+(y+.5)*b.height/270];
  await page.mouse.move(...p(110,140)); await page.mouse.down();
  await page.mouse.move(...p(110,156),{steps:4}); await page.mouse.up();
  const moved=await page.evaluate(()=>{
    const d=window.__MININOITA__.sim.airflow.devices, i=7;
    return {x:d.x[i],y:d.y[i],power:d.power[i],kind:d.kind[i],temp:d.temperature[i],dy:d.dy[i],count:d.active};
  });
  assert(moved.count===8 && Math.abs(moved.x-110)<2 && Math.abs(moved.y-140)<2 &&
    moved.power===1 && moved.kind===2 && moved.temp<0 && moved.dy>.98, JSON.stringify(moved));
  await loc('#windRemove').click();
  assert.equal(await page.evaluate(()=>window.__MININOITA__.sim.airflow.devices.active),7);
  await loc('#windPowerSwitch').click();
  assert.equal(await page.evaluate(()=>window.__MININOITA__.sim.airflow.devices.active),0);
  await loc('#windPowerSwitch').click();
  assert.equal(await page.evaluate(()=>window.__MININOITA__.sim.airflow.devices.active),7);
  const gl=await page.evaluate(()=>{
    const g=document.getElementById('world').getContext('webgl2'), ext=g?.getExtension('WEBGL_debug_renderer_info');
    return g ? g.getParameter(ext?.UNMASKED_RENDERER_WEBGL ?? g.RENDERER) : 'Canvas2D';
  });
  assert.equal(errors.length,0,JSON.stringify(errors));
  const report={browser:browser.version(),renderer:gl,debugOpened:false,geometrySwitches:2,
    measuredFlow:result,draggedSuction:moved,visibleOverlayPixels:pixel,pageErrors:errors};
  await writeFile(resolve(dir,'v23-wind-ui-smoke.json'),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report));
} finally { await browser?.close(); await server.close(); }
