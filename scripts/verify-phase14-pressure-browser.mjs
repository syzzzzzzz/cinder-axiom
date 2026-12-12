import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const require = createRequire(import.meta.url);
const { WATER } = require('../.test-build/core/materials');
const { CHANNELS } = require('../.test-build/physics/HydrostaticFixtures');
const app = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } });
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, headless: true,
    args: ['--enable-unsafe-swiftshader'] });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(app.resolvedUrls.local[0] + '?skipBench=1');
  await page.waitForFunction(() => Boolean(window.__GAME_API__));
  const load = () => page.evaluate(() => {
    window.__GAME_API__.loadPreset('HYDROSTATIC_LAB');
    window.__GAME_API__.setPaused(true);
  });
  const measure = () => page.evaluate(({ c, waterId }) => {
    const sim = window.__MININOITA__.sim, w = sim.world;
    const gauge = from => {
      const rows = [];
      for (let x=from; x<from+c.width; x++) {
        let row=c.bottom;
        while (row>0 && w.mat[(row-1)*w.width+x]===waterId) row--;
        rows.push(row);
      }
      return rows.sort((a,b)=>a-b)[c.width>>1];
    };
    const left = gauge(c.left), right = gauge(c.right);
    let spill=0, water=0;
    for (let i=0;i<w.size;i++) if(w.mat[i]===waterId) {
      water++;
      if(i%w.width>=376 && i%w.width<452) spill++;
    }
    return { tick: sim.ticks, left, right, difference: Math.abs(left-right), spill, water };
  }, { c: CHANNELS, waterId: WATER });
  const advance = () => page.evaluate(() => window.__GAME_API__.stepTicks(800));
  await load();
  const start = await measure();
  assert.equal(await page.locator('#extraLab').getAttribute('aria-pressed'), 'true');
  await advance();
  const on = await measure();
  assert.ok(on.difference <= 1);
  assert.ok(on.spill > 0 && on.water === start.water);
  const hint = await page.locator('#labHint').textContent();
  assert.match(hint, /求解器单位/);
  if (process.argv.includes('--wasm')) assert.match(hint, /WASM/);
  await load();
  await page.locator('#extraLab').click();
  assert.equal(await page.locator('#extraLab').getAttribute('aria-pressed'), 'false');
  await advance();
  const off = await measure();
  assert.ok(off.difference > 1);
  assert.equal(off.water,start.water);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({ compiler:'production Vite', renderer:'Chromium software', start, on, off, hint }));
} finally {
  await browser?.close();
  app.httpServer.close();
}
