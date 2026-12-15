// Test the production settings UI on HTTP; no event or discovery request reaches a receiver.
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import tools from './audio-browser.cjs';

const output = process.argv[2] || 'artifacts/phase16-telemetry.json';
const app = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } });
const origin = new URL(app.resolvedUrls.local[0]).origin;
let browser;
try {
  browser = await chromium.launch({ executablePath: tools.audioBrowser(chromium), args: ['--disable-webgl'] });
  const context = await browser.newContext({ serviceWorkers: 'block', acceptDownloads: true });
  const page = await context.newPage();
  const errors = [], heads = [], posts = [];
  page.on('pageerror', e => errors.push(e.message));
  const hold = { HEAD: true, POST: true };
  const release = [];
  await context.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url()), method = req.method();
    if (url.origin !== origin) {
      errors.push('external: ' + url.origin);
      return route.abort();
    }
    if (method === 'HEAD' && url.pathname === '/') heads.push(method);
    else if (url.pathname === '/api/telemetry') {
      assert.equal(method, 'POST');
      posts.push(req.postDataJSON().type);
    } else return route.continue();
    if (hold[method]) await new Promise(resolve => release.push(resolve));
    await route.fulfill({ status: 204, headers: { 'X-MiniNoita-Telemetry': '1' } });
  });
  // Also observe calls canceled before Chromium puts them on the network.
  await page.addInitScript(() => {
    const original = window.fetch;
    const log = window.consentAudit = { calls: [], aborted: [], canceled: [] };
    window.fetch = function (url, init) {
      const pending = original.call(this, url, init);
      if (init?.method === 'HEAD' || String(url).endsWith('/api/telemetry')) {
        log.calls.push(init.method);
        pending.catch(error => { if (error.name === 'AbortError') log.canceled.push(init.method); });
        init.signal?.addEventListener('abort', () => log.aborted.push(init.method), { once: true });
      }
      return pending;
    };
  });
  const open = async () => {
    await page.goto(origin + '/?skipBench=1');
    await page.waitForFunction(() => !!window.__GAME_API__);
    await page.locator('#hubTelemetry summary').click();
  };
  const check = page.locator('#hubTelemetry input[type=checkbox]');
  const stats = () => page.evaluate(() => ({
    ...window.consentAudit,
    journal: localStorage.getItem('mininoita.telemetry.events.v1'),
  }));
  const round = () => page.evaluate(async () => {
    const api = window.__GAME_API__;
    await api.startRoguelike('GRAMMAR-BLIND-14', { recordPlaytest: true, starterKit: 'oil', biomeId: 'MINES' });
    api.setMode('MENU');
  });
  const empty = { calls: [], aborted: [], canceled: [], journal: null };
  await open();
  assert.equal(await check.isChecked(), false);
  await round();
  const fresh = await stats();
  assert.deepEqual(fresh, empty);
  await check.evaluate(input => { input.click(); input.click(); });
  const deferred = await stats();
  assert.deepEqual(deferred, empty);
  assert.deepEqual([heads.length, posts.length], [0, 0]);
  const request = method => page.waitForRequest(req => req.method() === method);
  const discovering = request('HEAD');
  await check.check();
  await discovering;
  await round();
  assert.equal(JSON.parse((await stats()).journal).length, 2);
  await check.uncheck();
  const held = await stats();
  assert.deepEqual(held, { calls: ['HEAD'], aborted: ['HEAD'], canceled: ['HEAD'], journal: null });
  hold.HEAD = false;
  for (const resume of release.splice(0)) resume();
  await check.check();
  await page.getByText('已连接本站匿名接收端').waitFor();
  assert.equal(posts.length, 0);
  const sending = page.waitForRequest(req => req.method() === 'POST' &&
    req.postDataJSON().type === 'run_abandoned');
  await round();
  await sending;
  await check.uncheck();
  const revoked = await stats();
  assert.deepEqual(revoked.calls, ['HEAD', 'HEAD', 'POST', 'POST']);
  assert.deepEqual(revoked.aborted, revoked.calls);
  assert.deepEqual(revoked.canceled, ['HEAD', 'POST', 'POST']);
  assert.equal(revoked.journal, null);
  hold.POST = false;
  for (const resume of release.splice(0)) resume();
  await open();
  assert.equal(await check.isChecked(), false);
  const transfer = page.waitForEvent('download');
  await page.locator('#hubTelemetry button').click();
  const data = JSON.parse(await readFile(await (await transfer).path(), 'utf8'));
  assert.deepEqual(data, { version: 1, events: [] });
  assert.deepEqual(await stats(), empty);
  assert.equal(heads.length, 2);
  assert.deepEqual(posts.slice().sort(), ['run_abandoned', 'run_start']);
  assert.deepEqual(errors, []);
  const report = { freshRequests: fresh.calls.length, deferredRevokedRequests: deferred.calls.length,
    heldDiscoveryPosts: held.calls.filter(method => method === 'POST').length,
    interceptedHeads: heads.length, interceptedPosts: posts, abortErrors: revoked.canceled,
    reloadedEvents: data.events.length, errors };
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report));
} finally {
  await browser?.close();
  await app.close();
}
