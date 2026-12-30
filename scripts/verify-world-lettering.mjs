// Exercise real hot HUD paths, including multiple overlapping in-world positions, on built web or APK assets.
// The fixtures add an item and status at the actual player; no typography or layouts are mocked.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import tools from './audio-browser.cjs';
import { verifyNamedTouch } from './verify-named-touch.mjs';

const srv = await preview({ build: { outDir: process.env.HOTFIX_DIST || 'dist' },
  preview: { host: '127.0.0.1', port: 0, open: false } });
const errors = [];
let browser;
try {
  browser = await chromium.launch({ executablePath: tools.audioBrowser(chromium),
    args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  for (const [width, height, dpr] of [[1280, 720, 1], [844, 390, 3], [915, 412, 2.625], [390, 844, 3]]) {
    const mobile = dpr !== 1;
    const page = await browser.newPage({
      viewport: { width, height }, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: dpr,
    });
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    const start = new Date('2026-01-01T00:00:00Z');
    await page.clock.install({ time: start });
    await page.clock.pauseAt(new Date(+start + 1000));
    await page.goto(srv.resolvedUrls.local[0] + '?skipBench=1' + (mobile ? '&native=android&touch=1' : ''));
    await page.waitForFunction(() => Boolean(window.__GAME_API__));
    await page.evaluate(async () => {
      const api = window.__GAME_API__;
      await api.startRoguelike('AUDIT-PLAIN', { biomeId: 'CORROSIVE', starterKit: 'oil' });
      api.setPaused(false);
    });
    const step = async n => { for (let i = 0; i < n; i++) await page.clock.fastForward(17); };
    await step(3);
    await page.evaluate(() => {
      const { dungeon: d, wizard: { player: p } } = window.__MININOITA__;
      const item = { kind: 'part', x: p.x + 7, y: p.y, part: 'flux', beacon: true, price: 0 };
      d.gear.items.push(item);
      window.letteringTarget = item;
      d.juice.notify('碎裂暴击', p.x + 7, p.y);
      d.juice.notify('NO MANA', -1, -1);
      p.stains.corroded = 45;
    });
    await step(3);
    const compact = mobile && width > height;
    const result = await page.evaluate(compact => {
      // Only the two compact touch layouts deliberately replace the comparison panel with a touch action.
      const selector = '.world-lettering span:not([hidden])' + (compact ? '' : ',#gearComparison:not([hidden])');
      const labels = [...document.querySelectorAll(selector)];
      const rails = [...document.querySelectorAll('#wizardHUD,#tacticalMapDock,#dungeonBar,#riggingDock,' +
        '#touch-controls [data-touch-id],#onboarding,#discoveryToast')];
      const stage = document.querySelector('#stage').getBoundingClientRect();
      const failures = [];
      const text = [];
      const sizes = [];
      for (const n of labels) {
        const r = n.getBoundingClientRect(), s = getComputedStyle(n);
        const t = n.textContent;
        if (s.visibility !== 'visible' || s.pointerEvents !== 'none' || !r.width ||
            r.left < stage.left || r.right > stage.right || r.top < stage.top || r.bottom > stage.bottom)
          failures.push('unavailable ' + t + ' ' + JSON.stringify(r));
        for (const item of [n, ...n.querySelectorAll('*')]) {
          const style = getComputedStyle(item);
          const min = item.matches('strong,[data-kind=warning],[data-kind=action]') ? 16 : 13;
          const size = parseFloat(style.fontSize);
          if (size < min || parseFloat(style.lineHeight) / size < 1.349 ||
              item.scrollWidth > item.clientWidth + 1 || item.scrollHeight > item.clientHeight + 1) {
            failures.push('type ' + item.tagName + ' ' + size + ' ' + item.textContent);
          }
          sizes.push(size);
        }
        for (const other of [...rails, ...labels]) {
          const b = other.getBoundingClientRect();
          if (n === other || !b.width || !b.height) continue;
          if (r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top)
            failures.push(t + ' overlaps ' + (other.id || other.dataset.touchId || other.textContent));
        }
        text.push(t);
      }
      return { text, sizes, failures };
    }, compact);
    console.log(JSON.stringify({ width, height, dpr, ...result }));
    assert.deepEqual(result.failures, []);
    assert.ok(result.text.includes('碎裂暴击'));
    if (compact) console.log('Trusted touch pickup:', await verifyNamedTouch(page, step));
    else assert.ok(result.text.some(t => t.includes('交变磁通线圈')));
    assert.ok(result.text.some(t => t.includes('酸')));
    assert.ok(!result.text.includes('NO MANA'));
    await page.close();
  }
  assert.deepEqual(errors, []);
  console.log('DOM world lettering · 4 layouts · zero browser errors');
} finally {
  await browser?.close();
  await new Promise(resolve => srv.httpServer.close(resolve));
}
