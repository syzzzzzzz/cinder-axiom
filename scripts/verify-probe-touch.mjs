// QA #007. Drive the shipping menu and touch controls; inspect the world, never mutate it through an API.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { createServer, preview } from 'vite';
import browserTools from './audio-browser.cjs';

const bind = { host: '127.0.0.1', port: 0 };
const dist = process.env.HOTFIX_DIST;
const server = dist ? await preview({ build: { outDir: dist }, preview: bind }) :
  await createServer({ logLevel: 'error', server: { ...bind, hmr: false } });
let browser;
try {
  if ('listen' in server) await server.listen();
  const url = 'http://127.0.0.1:' + server.httpServer.address().port + '/?skipBench=1&native=android';
  browser = await chromium.launch({ executablePath: browserTools.audioBrowser(chromium), args: [
    '--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
  ] });
  const page = await browser.newPage({
    viewport: { width: 788, height: 359 }, deviceScaleFactor: 3.5, isMobile: true, hasTouch: true,
  });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const el = s => page.locator(s);
  const tap = s => el(s).tap();
  const key = id => '#touch-controls [data-touch-id="' + id + '"]';
  const drawer = () => tap(key('drawer'));
  const choose = async s => {
    await drawer();
    await tap('#touch-tool-drawer ' + s);
    await el('#touch-tool-drawer').waitFor({ state: 'hidden' });
  };
  const count = id => page.evaluate(m => window.__MININOITA__.sim.world.mat.filter(v => v === m).length, id);
  const armed = () => el('#probeTool').getAttribute('aria-pressed');
  const scope = el('#probeScope');
  const checkLayout = async () => {
    const r = await scope.boundingBox();
    assert.ok(r);
    for (const name of ['pause', 'erase', 'drawer', 'codex']) {
      const b = await el(key(name)).boundingBox();
      if (b) assert.ok(r.x + r.width <= b.x || b.x + b.width <= r.x ||
        r.y + r.height <= b.y || b.y + b.height <= r.y, 'scope overlaps ' + name);
    }
    return r.width * r.height / (788 * 359);
  };

  await page.goto(url);
  await page.waitForFunction(() => !!window.__GAME_API__);
  await tap('[data-page=sandbox]');
  await el('#hubLabs').getByText('空白画布', { exact: true }).tap();
  await el('#touch-controls[data-mode=tools]').waitFor();
  await choose('[data-m="4"]'); // wood
  await choose('#probeTool');
  assert.equal(await armed(), 'true');
  await page.touchscreen.tap(300, 100);
  assert.equal(await armed(), 'false');
  assert.equal(await count(4), 0, 'a probe must not paint through');
  await choose('#probePanelToggle');
  await el('#probeScopeChart').waitFor();
  await page.waitForFunction(() => document.getElementById('probeCaption').textContent.includes('CH1'));
  const compact = await checkLayout();
  assert.ok(compact < .10);
  const before = await el('#probeCaption').textContent();
  await page.touchscreen.tap(290, 126);
  const first = await count(4);
  assert.ok(first > 0, 'the first stroke must paint while the trace stays visible');
  assert.equal(await scope.isVisible(), true);
  await page.waitForFunction(old => document.getElementById('probeCaption').textContent !== old, before);

  // Mimic all four channels in the report. Full slots must never trap the player in placement.
  for (let id = 2; id <= 5; id++) {
    await tap('#probeQuick');
    await page.touchscreen.tap(200 + id * 25, 182);
    assert.equal(await armed(), 'false');
    if (id <= 4) await page.waitForFunction(n =>
      document.getElementById('probeCaption').textContent.includes('CH' + n), id);
  }
  assert.equal(await count(4), first);
  await tap('#probeFold');
  await el('#probeRead4').waitFor();
  await checkLayout();
  assert.equal(await el('#probeRoster button:visible').count(), 4);
  await page.touchscreen.tap(290, 154);
  const second = await count(4);
  assert.ok(second > first, 'expanded scope must still allow paint');
  await choose('[data-m="1"]'); // stone
  const oldStone = await count(1);
  await page.touchscreen.tap(280, 235);
  assert.ok(await count(1) > oldStone, 'selection replaces the brush without closing the scope');
  assert.equal(await scope.getAttribute('data-compact'), 'true');
  assert.equal(await scope.isVisible(), true);
  await tap(key('erase'));
  await page.touchscreen.tap(280, 235);
  assert.equal(await count(1), oldStone);
  await tap('#probeQuick');
  await tap('#probeClose');
  assert.equal(await armed(), 'false');
  assert.equal(await scope.isVisible(), false);
  await page.touchscreen.tap(280, 235);
  assert.ok(await count(1) > oldStone, 'closing cancels placement and restores the material');
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ test: 'QA-007', platform: 'Chromium touch 788×359 DPR 3.5',
    scopeAreaFraction: compact, woodPixels: [first, second], channels: 4, fullSlotsReleased: true,
    liveReadings: true, switchAndErase: true, closeCancels: true, errors }));
} finally {
  await browser?.close();
  if ('close' in server) await server.close();
  else server.httpServer.close();
}
