// Run against the actual built (or APK-extracted) assets, not a fake QA model.
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import tools from './audio-browser.cjs';

const output = resolve(process.argv[2] || 'artifacts/android-hotfix-qa');
await mkdir(output, { recursive: true });
const server = await preview({
  build: { outDir: process.env.HOTFIX_DIST || 'dist' },
  preview: { host: '127.0.0.1', port: 0 },
});
const browser = await chromium.launch({
  executablePath: tools.audioBrowser(chromium),
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
  const context = await browser.newContext({
    viewport: { width: 915, height: 412 }, isMobile: true, hasTouch: true, acceptDownloads: true,
  });
  const page = await context.newPage();
  await page.addInitScript(() => Object.defineProperty(navigator, 'share', { value: undefined }));
  const unexpected = [];
  page.on('pageerror', err => unexpected.push(err.message));
  page.on('console', m => {
    if (m.type() === 'error' && !m.text().includes('qa-recorder-test marker')) unexpected.push(m.text());
  });
  const url = server.resolvedUrls.local[0] + '?skipBench=1&touch=1';
  await page.goto(url);
  await page.waitForFunction(() => !!window.__GAME_API__);
  await page.evaluate(async () => {
    const api = window.__GAME_API__;
    api.setLightingBackend('legacy');
    await api.startRoguelike('GRAMMAR-BLIND-14', { biomeId: 'MINES', starterKit: 'oil' });
    api.setPaused(false);
  });
  const button = page.locator('#hubPauseLayer #qaBug');
  async function showPause() {
    const layer = page.locator('#hubPauseLayer');
    if (!await layer.isVisible()) {
      const control = page.locator('[data-touch-id=pause]');
      await control.waitFor({ state: 'visible' });
      const r = await control.boundingBox();
      await page.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2);
    }
    await button.waitFor({ state: 'visible' });
  }
  assert.ok(!await button.isVisible(), 'BUG must be absent from combat');
  await showPause();
  await page.waitForTimeout(1800); // Overwrite the ordinary 120-frame panel ring before opening BUG.
  const modal = page.locator('#qaRecorder');
  assert.equal(await modal.isVisible(), false);
  await page.evaluate(() => console.error('qa-recorder-test marker'));
  await button.tap();
  await modal.waitFor({ state: 'visible' });
  const state = await page.evaluate(() => window.__GAME_API__.getState());
  assert.equal(state.paused, true);
  await page.waitForTimeout(240);
  assert.equal(await page.evaluate(() => window.__GAME_API__.getState().ticks), state.ticks, 'paused under modal');
  await modal.locator('textarea').fill('热修验证：横屏下记录现场');
  await modal.locator('select').selectOption('UI遮挡');
  await modal.locator('[type=checkbox]').check();
  await modal.locator('[type=submit]').tap();
  await page.waitForFunction(() => !document.querySelector('[data-qa=export]').disabled);
  if (!(await modal.locator('li').innerText()).includes(' · PHS3 · ')) {
    const cause = await page.evaluate(() => new Promise(resolve => {
      const request = indexedDB.open('cinder-axiom-qa', 1);
      request.onsuccess = () => {
        const read = request.result.transaction('reports').objectStore('reports').get(1);
        read.onsuccess = () => { request.result.close(); resolve(read.result.snapshotError); };
      };
    }));
    throw Error('QA snapshot not captured: ' + cause);
  }
  assert.match(await modal.locator('li').innerText(), /UI遮挡 · PHS3 · 热修验证/);
  await page.touchscreen.tap(6, 200);
  await modal.waitFor({ state: 'hidden' });
  assert.equal(await page.evaluate(() => window.__GAME_API__.getState().paused), true);
  await page.locator('#hubResume').tap();
  await page.waitForFunction(tick => window.__GAME_API__.getState().ticks > tick, state.ticks);
  // Actual reload, not merely reopening the form, to check persistence.
  await page.reload();
  await page.waitForFunction(() => !!window.__GAME_API__);
  await page.evaluate(() => window.__GAME_API__.startRoguelike('GRAMMAR-BLIND-14', { starterKit: 'oil' }));
  await showPause();
  await button.tap();
  await modal.locator('[data-qa=list]').tap();
  await page.waitForFunction(() => !document.querySelector('[data-qa=export]').disabled);
  const zip = resolve(output, 'capture.zip');
  const exportButton = modal.locator('[data-qa=export]');
  const center = await exportButton.boundingBox();
  await page.evaluate(() => {
    window.__qaEventTrace = [];
    for (const name of ['pointerdown', 'pointerup', 'pointercancel', 'click'])
      window.addEventListener(name, e => window.__qaEventTrace.push([name, e.target?.outerHTML?.slice(0, 140)]), true);
  });
  const downloaded = await Promise.all([
    page.waitForEvent('download', { timeout: 6000 }),
    page.touchscreen.tap(center.x + center.width / 2, center.y + center.height / 2),
  ]).catch(async e => {
    const trace = await page.evaluate(() => window.__qaEventTrace);
    throw Error((await modal.locator('[role=status]').innerText()) + ' / ' + JSON.stringify(trace) + ' / ' + e.message);
  });
  await downloaded[0].saveAs(zip);
  execFileSync('unzip', ['-t', zip], { stdio: 'inherit' });
  const { reports } = JSON.parse(execFileSync('unzip', ['-p', zip, 'reports.json'], { encoding: 'utf8' }));
  assert.equal(reports.length, 1);
  const r = reports[0], { context: captured } = r;
  assert.equal(r.tag, 'UI遮挡');
  assert.equal(r.note, '热修验证：横屏下记录现场');
  assert.equal(captured.mode, 'ROGUELIKE');
  assert.equal(captured.timingSource, 'before-pause');
  assert.equal(captured.depth, 1);
  assert.equal(captured.biome, 'MINES');
  assert.equal(captured.viewport.width, 915);
  assert.equal(captured.viewport.height, 412);
  assert.equal(captured.tick, state.ticks);
  assert.ok(captured.frameMs.length && captured.frameMs.every(Number.isFinite));
  assert.ok(Number.isFinite(captured.player.x) && Number.isFinite(captured.player.y));
  assert.ok(r.errors.some(e => e.message.includes('qa-recorder-test marker')));
  const jpg = execFileSync('unzip', ['-p', zip, r.screenshot]);
  assert.equal(jpg.readUInt16BE(), 0xffd8);
  assert.ok(jpg.length > 4096);
  const phs = execFileSync('unzip', ['-p', zip, r.checkpoint], { maxBuffer: 64 << 20 });
  assert.equal(phs.toString('ascii', 0, 4), 'PHS3');
  const check = `(async () => {
    const { restoreDungeonFrame } = require('./.test-build/game/DungeonCheckpoint.js');
    const file = require('node:fs').readFileSync(process.argv[1]);
    const x = await restoreDungeonFrame(new Uint8Array(file));
    if (x.sim.ticks !== ${state.ticks} || x.d.run.biomeId !== 'MINES') process.exit(1);
    console.log('Verified PHS3 restore at tick', x.sim.ticks, 'and biome', x.d.run.biomeId);
  })().catch(error => { console.error(error); process.exit(1); })`;
  const snapshotFile = resolve(output, 'capture.phs3');
  await writeFile(snapshotFile, phs);
  await readFile('.test-build/game/DungeonCheckpoint.js');
  execFileSync(process.execPath, ['-e', check, snapshotFile], { stdio: 'inherit' });
  await modal.locator('[data-qa=clear]').tap();
  assert.equal(await modal.locator('li').count(), 1);
  await modal.locator('[data-qa=clear]').tap();
  await page.waitForFunction(() => !document.querySelector('#qaRecorder li'));
  await page.reload();
  await page.waitForFunction(() => !!window.__GAME_API__);
  await page.evaluate(() => window.__GAME_API__.startRoguelike('GRAMMAR-BLIND-14', { starterKit: 'oil' }));
  await showPause();
  await button.tap();
  await modal.locator('[data-qa=list]').tap();
  await page.getByText('还没有记录。').waitFor();
  assert.deepEqual(unexpected, []);
  const report = {
    renderer: 'Chromium SwiftShader',
    viewport: [915, 412],
    imageMode: r.imageMode, imageBytes: jpg.length, snapshotBytes: phs.length, tick: captured.tick,
    frameCount: captured.frameMs.length, pauseMenuClosePersistExportClear: true, nativeBridgeTested: false,
    unexpected,
  };
  await writeFile(resolve(output, 'qa-report.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(report);
} finally {
  await browser.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
