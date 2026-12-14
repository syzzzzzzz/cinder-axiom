// Run against immutable production files (dist or an extracted signed APK's assets/public).
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { preview } from 'vite';
import { chromium } from 'playwright-core';
import tools from './audio-browser.cjs';

const folder = resolve(process.argv[2] || 'dist');
const files = ['thermal-scalar', 'thermal-simd', 'field-solver'].map(name => '/wasm/' + name + '.wasm');
for (const path of files) {
  const bytes = await readFile(folder + path);
  assert.ok(WebAssembly.validate(bytes), 'Invalid file ' + path);
  console.log('WASM_ASSET', path, 'bytes=' + bytes.length, 'sha256=' + createHash('sha256').update(bytes).digest('hex'));
}
const server = await preview({ build:{outDir:folder}, preview:{host:'127.0.0.1',port:0,open:false} });
let browser;
try {
  browser = await chromium.launch({ executablePath:tools.audioBrowser(chromium),
    args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader'] });
  const page = await browser.newPage();
  const errors = [], requests = new Map();
  page.on('pageerror', e => errors.push(e.message));
  page.on('response', r => {
    const path = new URL(r.url()).pathname;
    if (files.includes(path)) requests.set(path, {status:r.status(), mime:r.headers()['content-type']});
  });
  // Load the normal production entry. Do not rewrite the runtime backend or intercept any binary.
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForFunction(() => !!window.__GAME_API__);
  for (const path of files) assert.deepEqual(requests.get(path), {status:200,mime:'application/wasm'});
  const data = await page.evaluate(() => {
    const api = window.__GAME_API__;
    api.loadPreset('steady-state-stress');
    api.stepTicks(10);
    const thermal = window.__DEBUG_METRICS__.thermalBackend;
    api.loadPreset(22);
    const initial = window.__DEBUG_METRICS__.thermalBackend.field.nativeCalls;
    api.stepTicks(12);
    const induction = window.__DEBUG_METRICS__.thermalBackend.field;
    return {thermal,induction,fieldCallsOnInduction:induction.nativeCalls-initial};
  });
  console.log('WASM_HTTP', JSON.stringify([...requests]));
  console.log('NATIVE_RUNTIME', JSON.stringify(data));
  assert.match(data.thermal.effective, /^wasm-/);
  assert.ok(data.thermal.nativeCalls > 0 && !data.thermal.failures && !data.thermal.assetFailure);
  assert.ok(data.induction.loadedBytes > 0 && data.fieldCallsOnInduction > 0);
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await new Promise(done => server.httpServer.close(done));
}
