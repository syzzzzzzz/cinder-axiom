// Check actual production chunk loading and capability gating independently of the Node differential.
import assert from 'node:assert/strict';
import { preview } from 'vite';
import { chromium } from 'playwright-core';

const server = await preview({ preview: { host:'127.0.0.1', port:0, open:false } });
let browser;
try {
  browser = await chromium.launch({
    executablePath:process.env.CHROMIUM_PATH, headless:true, args:['--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(server.resolvedUrls.local[0]);
  assert.equal(await page.evaluate(() => crossOriginIsolated),true);
  await page.waitForFunction(() => window.__DEBUG_METRICS__?.thermalBackend.trial.length,undefined,{ timeout:15000 });
  const status = await page.evaluate(() => window.__DEBUG_METRICS__.thermalBackend);
  console.log(JSON.stringify(status));
  assert.equal(status.trial.length,3);
  for (const row of status.trial) {
    assert.ok(row.exact && row.p50 > 0 && row.p95 >= row.p50);
    if (row.mode !== 'ts') assert.ok(row.nativeCalls > 0);
  }
  await page.evaluate(() => {
    window.__GAME_API__.loadPreset('steady-state-stress');
    window.__GAME_API__.stepTicks(4);
  });
  const live = await page.evaluate(() => window.__DEBUG_METRICS__.thermalBackend);
  console.log(JSON.stringify({ effective:live.effective, nativeCalls:live.nativeCalls, failures:live.failures }));
  assert.equal(live.effective,status.recommended);
  assert.equal(live.failures,0);
  assert.deepEqual(errors,[]);
} finally {
  await browser?.close();
  server.httpServer.close();
}
