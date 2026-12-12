import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const app = await preview({ preview: { host:'127.0.0.1', port:0, open:false } });
let browser;
try {
  browser = await chromium.launch({ executablePath:process.env.CHROMIUM_PATH, headless:true,
    args:['--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport:{width:1280,height:900} });
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(app.resolvedUrls.local[0]+'?skipBench=1');
  await page.waitForFunction(()=>Boolean(window.__GAME_API__));
  await page.evaluate(()=>{
    window.__GAME_API__.loadPreset('HYDROSTATIC_LAB');
    window.__GAME_API__.setPaused(true);
  });
  await page.locator('#probeShape').selectOption('region');
  await page.locator('#probeTool').click();
  const canvas=page.locator('#world');
  await canvas.scrollIntoViewIfNeeded();
  const box=await canvas.boundingBox();
  assert.ok(box);
  const point=(x,y)=>[box.x+box.width*(x+.5)/480,box.y+box.height*(y+.5)/270];
  await page.mouse.move(...point(43,70));
  await page.mouse.down();
  await page.mouse.move(...point(201,217),{steps:3});
  await page.mouse.up();
  await page.locator('#probePanelToggle').click();
  await page.locator('#probeMassStart').click();
  await page.evaluate(()=>window.__GAME_API__.stepTicks(160));
  await page.locator('#probeMassRead').click();
  const status=await page.locator('#probeMassValues').textContent();
  assert.match(status,/闭合.*余差 0/);
  const metric=page.locator('#probeChannel');
  await metric.selectOption('overview');
  await page.waitForFunction(()=>document.querySelector('#probeScopeChart').style.height==='210px');
  await metric.selectOption('magneticFlux');
  await page.waitForFunction(()=>document.querySelector('#probeCaption').textContent.includes('ΦB'));
  await page.locator('#probeDetails summary').click();
  await page.waitForFunction(()=>document.querySelector('#probeValues').textContent.includes('dΦB/dt'));
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({region:'R1',batchUnits:'solver units',status,errors}));
} finally {
  await browser?.close();
  app.httpServer.close();
}
