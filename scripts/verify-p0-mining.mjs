// Real mouse/keyboard and CDP touch input, production dungeon and starter wands.
// Only the ordinary masonry target is synthetic. The browser clock fixes gesture durations.
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import tools from './audio-browser.cjs';
import { waitForGame } from './browser-ready.mjs';

const server = await preview({
  build: { outDir: process.env.HOTFIX_DIST || 'dist' },
  preview: { host: '127.0.0.1', port: 0, open: false },
});
let browser;
const cases = [];
try {
  browser = await chromium.launch({
    executablePath: tools.audioBrowser(chromium),
    args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  for (const mobile of [false, true]) {
    const context = await browser.newContext({
      viewport: mobile ? { width: 844, height: 390 } : { width: 1280, height: 900 },
      isMobile: mobile, hasTouch: mobile, deviceScaleFactor: mobile ? 3 : 1,
    });
    try {
      const page = await context.newPage(), errors = [];
      page.on('pageerror', e => errors.push(e.message));
      const cdp = await context.newCDPSession(page);
      const touch = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
      const clock = new Date('2026-01-01T00:00:00Z');
      await page.clock.install({ time: clock });
      await page.clock.pauseAt(new Date(+clock + 1000));
      const advance = ms => page.clock.fastForward(ms);
      await page.goto(server.resolvedUrls.local[0] + '?skipBench=1' + (mobile ? '&touch=1&native=android' : ''));
      await waitForGame(page);
      await page.evaluate(async () => {
        const game = window.__GAME_API__;
        game.setLightingBackend('legacy');
        await game.startRoguelike('AUDIT-PLAIN', { biomeId: 'CORROSIVE' });
        game.setPaused(false);
      });
      await advance(34);
      await advance(250);
      const wall = await page.evaluate(() => {
        const { sim, wizard, dungeon } = window.__MININOITA__, w = sim.world;
        const rig = wizard.wands.slots[0].rig;
        if (!rig || !wizard.wands.setRig(1, { ...rig, CHASSIS: 'drill' })) throw Error('drill fixture failed');
        const x = dungeon.layout.spawn.x + 18, y = dungeon.layout.spawn.y;
        for (let j = y - 3; j < y + 12; j++) for (let i = x; i < x + 8; i++) {
          if (w.mat[j * w.width + i] !== 0 || w.isBedrock(i, j)) throw Error('blocked approach');
          w.set(i, j, 1);
          sim.dirty.paint(i, j);
        }
        return { x, y };
      });
      const snapshot = () => page.evaluate(({ x, y }) => {
        const { wizard, sim } = window.__MININOITA__, w = sim.world;
        let stone = 0;
        for (let j = y - 3; j < y + 12; j++) for (let i = x; i < x + 8; i++) {
          stone += Number(w.mat[j * w.width + i] === 1);
        }
        return { stone, casts: wizard.wands.casts, charge: wizard.wands.slots[1].charge, held: wizard.casting };
      }, wall);
      const center = async selector => {
        const rect = await page.locator(selector).boundingBox();
        assert.ok(rect, selector);
        return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, id: 1 };
      };
      const slot = mobile ? '#touch-controls [data-touch-id=wand2]' : '#wandSlots button:nth-child(2)';
      if (mobile) {
        await advance(17); // Compact HUD mounts the secondary only once the fixture is usable.
        assert.equal(await page.locator(slot).isVisible(), true);
        await touch('touchStart', await center(slot));
        await touch('touchEnd');
      } else await page.keyboard.press('Digit2');
      await advance(17);
      await advance(255);
      assert.equal(await page.locator(slot).getAttribute('aria-pressed'), 'true');
      assert.equal(await page.locator(slot).getAttribute('data-hazard'), 'dig');
      assert.match(await page.locator(slot).evaluate(el => getComputedStyle(el, '::before').content), /!/);
      if (mobile) {
        const text = await page.locator('[data-touch-id=cast]').evaluate(el => getComputedStyle(el, '::after').content);
        assert.match(text, /0\.2/);
      }
      const aim = await page.evaluate(({ x, y }) => {
        const v = window.__GAME_API__.getState().viewport;
        const box = document.querySelector('#world').getBoundingClientRect();
        return {
          x: box.left + (x + 3.5 - v.x) * box.width / v.width,
          y: box.top + (y + 5.5 - v.y) * box.height / v.height,
        };
      }, wall);
      const down = async () => {
        if (mobile) {
          const b = await center('#touch-controls [data-touch-id=cast]');
          await touch('touchStart', b);
          await touch('touchMove', { ...b, x: b.x + 28 }); // beyond aim dead zone, still no instant cut
        } else {
          await page.mouse.move(aim.x, aim.y);
          await page.mouse.down();
        }
      };
      const up = () => mobile ? touch('touchEnd') : page.mouse.up();
      const before = await snapshot();
      assert.equal(before.stone, 120);
      assert.ok(before.charge > 0, 'the drill uses the live rig capacitor');
      await down();
      await advance(120);
      await up();
      await advance(270);
      const tap = await snapshot();
      assert.deepEqual(tap, before, 'no early or deferred cast after a 120 ms tap');
      if (!mobile) {
        await page.keyboard.down('c');
        await advance(100);
        await page.keyboard.up('c');
        await advance(260);
        assert.deepEqual(await snapshot(), before, 'no keyboard bypass');
      }
      await down();
      await advance(170);
      const preheat = await snapshot();
      assert.deepEqual(preheat, before, 'no mining before warm-up');
      await advance(55);
      const drilled = await snapshot();
      assert.ok(drilled.held && drilled.casts === 1 && drilled.stone < before.stone && drilled.charge < before.charge,
        JSON.stringify(drilled));
      await up();
      await advance(250);
      const after = await snapshot();
      assert.ok(!after.held && after.casts === 1);
      // Reconfiguring the same slot must also refresh its badge, without a selection round trip.
      await page.evaluate(() => {
        const wands = window.__MININOITA__.wizard.wands;
        wands.setRig(1, { ...wands.slots[1].rig, CHASSIS: 'jet', PAYLOAD: 'acid' });
      });
      await advance(35);
      assert.equal(await page.locator(slot).getAttribute('data-hazard'), 'breach');
      assert.match(await page.locator(slot).evaluate(el => getComputedStyle(el, '::before').content), /!/);
      await page.evaluate(() => {
        const wands = window.__MININOITA__.wizard.wands;
        wands.setRig(1, { ...wands.slots[1].rig, PAYLOAD: 'empty' });
      });
      await advance(35);
      assert.equal(await page.locator(slot).getAttribute('data-hazard'), '');
      assert.deepEqual(errors, []);
      cases.push({ input: mobile ? 'touch-drag' : 'mouse+keyboard', before, tap120: tap, held170: preheat,
        held225: drilled, released: after, hazardRefresh: true, errors });
    } finally { await context.close(); }
  }
  const report = { browser: browser.version(), cases };
  if (process.argv[2]) await writeFile(process.argv[2], JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report));
} finally {
  await browser?.close();
  await server.close();
}
