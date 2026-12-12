// Smoke-test the shipped UI, real pointer capture and real browser downloads. Build first.
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const dir=resolve(process.env.PROBE_EVIDENCE_DIR||'artifacts');
const server=await preview({build:{outDir:process.env.PROBE_BUILD_DIR||'dist'},
  preview:{host:'127.0.0.1',port:0},logLevel:'error'});
let browser;
try{
  await mkdir(dir,{recursive:true});
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,
    args:process.env.MININOITA_SWIFTSHADER==='1'?
      ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']:[]});
  const page=await browser.newPage({viewport:{width:1360,height:900},deviceScaleFactor:1});
  const errors=[];page.on('pageerror',e=>errors.push(String(e)));
  const loc=s=>page.locator(s);
  const point=async(x,y)=>{
    const c=loc('#world');await c.scrollIntoViewIfNeeded();const b=await c.boundingBox();
    return [b.x+(x+.5)*b.width/480,b.y+(y+.5)*b.height/270];
  };
  const downAt=async(x,y)=>page.mouse.click(...await point(x,y));
  const drag=async(x,y,xx,yy)=>{
    const a=await point(x,y),b=await point(xx,yy);
    await page.mouse.move(...a);await page.mouse.down();await page.mouse.move(...b,{steps:4});await page.mouse.up();
  };
  const enter=async(name)=>{
    await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/?skipBench=1');
    await loc('[data-page="sandbox"]').click();await page.getByRole('button',{name}).click();
    await loc('#probeTool').waitFor();assert.equal(await loc('body.debug-open').count(),0);
    await page.evaluate(()=>window.__GAME_API__.setPaused(true));
  };
  await enter(/^空白画布$/);
  const cell=async(x,y)=>page.evaluate(([x,y])=>{
    const w=window.__MININOITA__.sim.world;return w.mat[y*w.width+x];
  },[x,y]);
  await loc('#probeTool').click();await downAt(94,124);
  assert.equal(await cell(94,124),0,'probe must not paint');
  await loc('#probeTool').click();await downAt(94,124);
  assert.notEqual(await cell(94,124),0,'normal sandbox brush recovers after probe disarms');
  await enter(/拟真风洞实验室/);await loc('#windSection').selectOption('venturi');
  await loc('#windPlace').click();await loc('#probeTool').click();
  assert.equal(await loc('#windPlace').getAttribute('aria-pressed'),'false');
  await downAt(130,132);await downAt(235,132);
  const old=await page.evaluate(()=>window.__GAME_API__.getProbes());
  assert.deepEqual(old.map(p=>[p.x,p.y]),[[130,132],[235,132]]);
  await loc('#probeShape').selectOption('line');await loc('#probeTool').click();
  await drag(235,112,235,152);
  await loc('#probeShape').selectOption('region');await loc('#probeTool').click();
  await drag(332,163,359,174);
  await loc('#windPlace').click();assert.equal(await loc('#probeTool').getAttribute('aria-pressed'),'false');
  await loc('#windPlace').click();
  await page.evaluate(()=>window.__GAME_API__.stepTicks(150));
  await loc('#probePanelToggle').click();await loc('#probeChannel').selectOption('speed');
  await loc('#probeReadL1').click();await loc('#probeDetails summary').click();
  await loc('#probeValues').getByText('平均法向风速 px/tick',{exact:true}).waitFor();
  await loc('#probeReadR1').click();await loc('#probeValues').getByText('材质 1',{exact:true}).waitFor();
  const download=async(which)=>{
    const event=page.waitForEvent('download');await loc('#probe'+which).click();const d=await event;
    return await readFile(await d.path(),'utf8');
  };
  const [csv,raw]=[await download('Csv'),await download('Json')], json=JSON.parse(raw);
  assert.equal(json.probes.length,4);
  const tick0=json.probes[0].rows[0].tick;
  for(const p of json.probes){
    assert.equal(p.rows.length,150);
    assert(p.rows.every((r,j)=>r.tick===tick0+j&&Number.isFinite(r.timestampMs)));
  }
  assert.equal(csv.trimEnd().split('\r\n').length,1+4*150);
  const [up,throat,line,region]=json.probes.map(p=>p.rows.at(-1));
  assert(throat.speed>up.speed&&throat.staticPressure<up.staticPressure&&throat.dynamicPressure>up.dynamicPressure);
  assert(line.meanNormalVelocity>0&&line.peakSpeed>0&&Number.isFinite(line.liquidPxPerSec));
  assert(region.count1>0&&region.minTemperature<=region.maxTemperature&&Number.isFinite(region.kineticEnergy));
  await loc('#probeRead2').click();await loc('#probeDetails summary').click();
  await page.screenshot({path:resolve(dir,'v23-probe-dashboard.png')});
  await loc('#probeClear').click();
  await page.waitForFunction(()=>document.querySelector('#probeCsv').disabled);
  assert.equal((await page.evaluate(()=>window.__GAME_API__.getProbes())).length,2);
  await page.evaluate(()=>window.__GAME_API__.stepTicks(1));
  await page.waitForFunction(()=>!document.querySelector('#probeJson').disabled);
  const single=JSON.parse(await download('Json'));assert(single.probes.every(p=>p.rows.length===1));
  const gl=await page.evaluate(()=>{
    const g=document.getElementById('world').getContext('webgl2'),ext=g?.getExtension('WEBGL_debug_renderer_info');
    return g?g.getParameter(ext?.UNMASKED_RENDERER_WEBGL??g.RENDERER):'Canvas2D';
  });
  assert.deepEqual(errors,[]);
  const report={engine:browser.version(),renderer:gl,publicModes:['上帝沙盒 / 空白画布','上帝沙盒 / 拟真风洞实验室'],
    debugOpened:false,csvBytes:Buffer.byteLength(csv),jsonBytes:Buffer.byteLength(raw),csvDataRows:600,
    continuousTicks:[tick0,tick0+149],restoredBrush:true,mutualToolExclusion:true,
    observations:{upstream:up,throat,line,region},clearRetainedFourPlacements:true,pageErrors:errors};
  await writeFile(resolve(dir,'v23-probe-ui-smoke.json'),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify({csvBytes:report.csvBytes,jsonBytes:report.jsonBytes,interval:report.continuousTicks,
    upstream:up.speed,throat:throat.speed,sectionVelocity:line.meanNormalVelocity,renderer:gl}));
}finally{await browser?.close();await server.close();}
