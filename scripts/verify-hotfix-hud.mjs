// Mobile Chromium geometry/interaction test, not a physical Android display test.
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { createServer, preview } from 'vite';
import tools from './audio-browser.cjs';

const dist = process.env.HOTFIX_DIST;
const options = { host: '127.0.0.1', port: 0 };
const server = dist ? await preview({ build: { outDir: dist }, preview: options }) :
  await createServer({ logLevel: 'error', server: { ...options, hmr: false } });
if (!dist) await server.listen();
const browser = await chromium.launch({
  executablePath: tools.audioBrowser(chromium),
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const reports = [], errors = [];
try {
  for (const [width, height] of [[844, 390], [915, 412]]) {
    const ctx = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    const cdp = await ctx.newCDPSession(page);
    const insets = { top: 9, left: 32, right: 18, bottom: 8 };
    let safeAreaSource = 'cdp';
    try { await cdp.send('Emulation.setSafeAreaInsets', { insets }); }
    catch {
      safeAreaSource = 'CSS injection (CDP does not expose native insets)';
      await page.addInitScript(values => document.addEventListener('DOMContentLoaded', () => {
        for (const [side, value] of Object.entries(values)) {
          document.documentElement.style.setProperty('--play-safe-' + side, value + 'px');
        }
      }), insets);
    }
    const initial = new Date('2026-01-01T00:00:00Z');
    await page.clock.install({ time: initial });
    await page.clock.pauseAt(new Date(+initial + 1000));
    const serverUrl = server.resolvedUrls.local[0];
    await page.goto(serverUrl + '?skipBench=1');
    await page.waitForFunction(() => !!window.__GAME_API__);
    const start = async () => {
      await page.evaluate(async () => {
        const api = window.__GAME_API__;
        api.setLightingBackend('legacy');
        await api.startRoguelike('GRAMMAR-BLIND-14', { biomeId: 'MINES', starterKit: 'oil' });
        api.setPaused(false);
      });
      await page.clock.fastForward(17);
    };
    await start();
    const read = () => page.evaluate(() => {
      const bounds = e => {
        const r = e.getBoundingClientRect(), style = getComputedStyle(e);
        return { x: r.x, y: r.y, w: r.width, h: r.height,
          hit: e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)),
          opacity: Number(style.opacity), pointerEvents: style.pointerEvents };
      };
      const hp = bounds(document.querySelector('#wizardHUD'));
      const run = bounds(document.querySelector('#dungeonBar'));
      const entry = bounds(document.querySelector('.lore-entry'));
      const epigraph = bounds(document.querySelector('.lore-note'));
      const keys = [...document.querySelectorAll('#touch-controls [data-touch-id]')]
        .filter(e => e.getClientRects().length).map(e => ({ id: e.dataset.touchId, ...bounds(e) }));
      return { hp, run, entry, epigraph, keys };
    });
    const scene = await read();
    const { hp, run, entry, epigraph, keys } = scene;
    const separated = (a, b) => a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
    assert.equal(hp.x, insets.left + 6);
    assert.equal(hp.y, insets.top + 6);
    assert.ok(separated(hp, run));
    for (const box of [entry, epigraph]) {
      assert.ok(box.w > 0 && box.h > 0 && box.pointerEvents === 'none');
      assert.ok(separated(hp, box) && separated(run, box), JSON.stringify(scene));
      assert.ok(Math.abs(box.x + box.w / 2 - (width + insets.left - insets.right) / 2) < 1);
    }
    assert.ok(keys.length >= 12 && keys.every(k => k.hit && [entry, epigraph, hp, run].every(b => separated(k,b))),
      JSON.stringify(scene));
    await page.clock.fastForward(1800);
    assert.ok((await read()).entry.w > 0);
    await page.clock.fastForward(1200);
    assert.equal((await read()).entry.w, 0, 'Entry title should be dismissed at 3 s');
    await start();
    await page.evaluate(() => {
      const d = window.__MININOITA__.dungeon;
      d.wizard.player.x = d.layout.spawn.x + 90;
    });
    await page.clock.fastForward(17);
    assert.equal(await page.locator('.lore-entry').getAttribute('data-fading'), 'true');
    await page.clock.fastForward(250);
    assert.equal((await read()).entry.w, 0, 'Exiting the lobby should dismiss guidance early');
    reports.push({ width, height, insets, safeAreaSource, hp, run, entry, epigraph,
      nonOverlappingControls: keys.map(k => k.id), timeout: true, leavesSpawn: true });
    await ctx.close();
  }
  assert.deepEqual(errors, []);
  const output = JSON.stringify({ renderer: 'Chromium SwiftShader', reports, errors }, null, 2);
  if (process.argv[2]) await writeFile(process.argv[2], output + '\n');
  console.log(output);
} finally {
  await browser.close();
  if (dist) await new Promise(resolve => server.httpServer.close(resolve));
  else await server.close();
}
