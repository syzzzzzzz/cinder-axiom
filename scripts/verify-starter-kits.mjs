// Run against a built game, not a stubbed picker: CHROMIUM_PATH=... node scripts/verify-starter-kits.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { audioBrowser } from './audio-browser.cjs';

const groups = [['oil', 'storm', 'frost'], ['cinder', 'lodestone', 'auger']];
const chambers = ['jet', 'rail', 'prism', 'mortar', 'pulse', 'drill'];
const server = await preview({ build: { outDir: process.env.FLOW_DIST || 'dist' },
  preview: { host: '127.0.0.1', port: 0, open: false } });
let browser;
try {
  browser = await chromium.launch({ executablePath: audioBrowser(chromium),
    args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  for (const [index, id] of groups.flat().entries()) {
    const [width, height] = [[1280,720], [915,412], [844,390]][index % 3], touch = width < 1000;
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch, isMobile: touch,
      deviceScaleFactor: touch ? 2 : 1 });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(45000);
    const start = new Date('2026-01-01T00:00:00Z');
    await page.clock.install({ time: start });
    await page.clock.pauseAt(new Date(+start + 1000));
    // Verify all six unlocked cards in one test. Production and fresh profiles still enforce progression.
    await page.addInitScript(()=>{
      localStorage.setItem('cinder-axiom.parts.v1',JSON.stringify({
        known:['rail','prism','mortar','pulse','drill','flux','brine'],
      }));
    });
    await page.goto(server.resolvedUrls.local[0] + '?skipBench=1' + (touch ? '&native=android&touch=1' : '') +
      (index >= 3 ? '&lang=en' : ''));
    const hit = async selector => {
      const element = page.locator(selector);
      await element.waitFor({ state: 'visible' });
      await element.evaluate(n => n.scrollIntoView({ block: 'center', behavior: 'instant' }));
      const b = await element.boundingBox();
      assert.ok(b?.width && b.height, selector);
      const x = b.x + b.width / 2, y = b.y + b.height / 2;
      if (touch) await page.touchscreen.tap(x, y);
      else await page.mouse.click(x, y);
    };
    await page.waitForFunction(() => !!window.__GAME_API__, null, { polling: 100 });
    await hit('#hubUtility');
    await page.locator('#hubSeed').fill('AUDIT-PLAIN');
    await hit('#hubRun button[type=submit]');
    const picker = page.locator('#runKitPicker');
    await picker.waitFor({ state: 'visible' });
    const checkPage = async n => {
      const result = await picker.evaluate(dialog => {
        const cards = [...dialog.querySelectorAll('[data-starter-kit]')].filter(q => q.getClientRects().length);
        const rect = dialog.getBoundingClientRect();
        return { ids: cards.map(q => q.dataset.starterKit),
          fits: rect.top >= 0 && rect.bottom <= innerHeight && rect.left >= 0 && rect.right <= innerWidth &&
            dialog.scrollHeight <= dialog.clientHeight && dialog.scrollWidth <= dialog.clientWidth &&
            cards.every(q => !q.disabled && q.scrollWidth <= q.clientWidth && q.scrollHeight <= q.clientHeight) };
      });
      assert.deepEqual(result, { ids: groups[n], fits: true });
    };
    await checkPage(0);
    await hit('[data-kit-page="1"]');
    await checkPage(1);
    if (index < 3) await hit('[data-kit-page="0"]');
    await hit('[data-starter-kit="' + id + '"]');
    await page.clock.fastForward(185);
    const state = await page.evaluate(() => {
      const { dungeon: d, wizard: p } = window.__MININOITA__, w = p.wands, kit = w.slots[0].rig;
      return { kit, reserve: w.slots[1].rig, slots: w.slots.length, ownership: d.run.parts.counts,
        depth: d.run.floor, playing: !document.querySelector('#runKitPicker').open &&
          d.run.state === 'playing' && !window.__GAME_API__.getState().paused,
        real: !!d.tower?.grammar && !d.run.isSandboxed && !d.run.debugAssisted,
        misfire: !!(p.casting || p.fireTap || w.casts || w.shots) };
    });
    assert.equal(state.kit.CHASSIS, chambers[index]);
    assert.deepEqual(state.reserve, {});
    assert.equal(state.slots, 2);
    assert.ok(Object.values(state.kit).every(q => state.ownership[q] === 1));
    assert.ok(state.depth === 1 && state.playing && state.real && !state.misfire, JSON.stringify(state));
    assert.deepEqual(errors, []);
    console.log('STARTER_KIT', JSON.stringify({ id, width, height, pages: [3, 3], ...state, errors }));
    await page.close();
  }
} finally {
  await browser?.close();
  await new Promise(done => server.httpServer.close(done));
}
