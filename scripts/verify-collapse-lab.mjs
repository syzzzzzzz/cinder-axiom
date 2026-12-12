import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

const executablePath = process.env.CHROMIUM_PATH || chromium.executablePath();
const url = pathToFileURL(resolve(process.argv[2] ?? 'collapse-lab-offline.html'));
const browser = await chromium.launch({ executablePath });
try {
  const page = await browser.newPage({ viewport: { width: 920, height: 1000 } });
  const errors = [], external = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('request', request => { if (/^https?:/.test(request.url())) external.push(request.url()); });
  const read = selector => page.locator(selector).textContent();
  const isText = (selector, value) => page.waitForFunction(
    ([selector, value]) => document.querySelector(selector)?.textContent === value, [selector, value],
  );
  const click = selector => page.locator(selector).click();
  await page.goto(url.href);
  await isText('#water', '1204 / 1204');
  await page.waitForTimeout(3600);
  assert.equal(await read('#tick'), '0', 'waiting on the home frame must not exhaust the input window');
  await click('#sound');
  await isText('#sound', '关闭声音');
  await click('#cut');
  await click('#pause');
  assert.equal(await read('#drop'), '–');
  await click('#pause');
  await isText('#settle', '71');
  assert.equal(await read('#drop'), '18');
  assert.equal(await read('#splash'), '32');
  await click('#resume');
  await page.getByText('对照一致', { exact: false }).waitFor();
  await page.reload();
  await click('#resume');
  await isText('#settle', '71');
  await click('#reset');
  await isText('#tick', '0');
  await click('#cut');
  await click('#brace');
  await isText('#tick', '200');
  assert.equal(await read('#drop'), '–');
  assert.equal(await read('#splash'), '–');
  assert.equal(await read('#water'), '1204 / 1204');
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(errors, []);
  assert.deepEqual(external, []);
  console.log(JSON.stringify({
    offline: true, externalRequests: 0, consoleErrors: 0, holdAtStart: true, pause: true, narrowLayout: true,
    audioContextStarted: true, extracted: 18, splash: 32, settled: 71,
    replayIdentical: true, reloadRecovery: true, braceCanceled: true, water: 1204,
  }));
} finally {
  await browser.close();
}
