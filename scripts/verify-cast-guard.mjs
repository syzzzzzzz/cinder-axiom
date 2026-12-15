// Production UI with Chromium pointer input. The clock controls only timing; never modify cast state.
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
const seed = '154L-R1K';
const cast = '#touch-controls [data-touch-id=cast]';
const dialogOnly = process.env.GUARD_DIALOG_ONLY === '1';

async function run(browser, mobile) {
  const viewport = mobile ? { width: 788, height: 359 } : { width: 1440, height: 900 };
  const ctx = await browser.newContext({
    viewport, hasTouch: mobile, isMobile: mobile, deviceScaleFactor: mobile ? 3.5 : 1,
  });
  const page = await ctx.newPage(), cdp = await ctx.newCDPSession(page), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const time = new Date('2026-01-01T00:00:00Z');
  await page.clock.install({ time });
  await page.clock.pauseAt(new Date(+time + 1000));
  await page.goto(server.resolvedUrls.local[0] + '?skipBench=1' + (mobile ? '&native=android&touch=1' : ''));
  await waitForGame(page);
  const now = () => page.evaluate(() => performance.now());
  const advance = ms => page.clock.fastForward(ms);
  const snap = () => page.evaluate(() => {
    const w = window.__MININOITA__.wizard;
    return { casts: w.wands.casts, held: w.casting, queued: w.fireTap };
  });
  const center = selector => page.locator(selector).evaluate(el => {
    el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    const r = el.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
    if (!r.width || !el.contains(document.elementFromPoint(x, y))) throw Error('Obscured: ' + el.outerHTML.slice(0, 160));
    return { x, y, id: 1 };
  });
  const click = async selector => {
    const p = await center(selector);
    if (mobile) await page.touchscreen.tap(p.x, p.y);
    else await page.mouse.click(p.x, p.y);
  };
  const touch = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  async function startCast() {
    if (mobile) {
      const point = await center(cast);
      await touch('touchStart', point);
      await touch('touchMove', { ...point, x: point.x - 34, y: point.y - 14 });
    } else {
      const p = await center('#world');
      await page.mouse.move(p.x, p.y);
      await page.mouse.down();
    }
  }
  const release = () => mobile ? touch('touchEnd') : page.mouse.up();
  const checks = [];
  async function check(event, edge, expected) {
    const quiet = { casts: expected, held: false, queued: false };
    assert.deepEqual(await snap(), quiet, event + ': no pending cast from UI');
    const elapsed = await now() - edge;
    assert.ok(elapsed < 100, event + ': missing immediate interval ' + elapsed);
    await startCast();
    const immediate = await snap();
    assert.deepEqual(immediate, quiet, event + ': immediate press');
    await release();
    await advance(199 - elapsed);
    assert.equal(await now() - edge, 199);
    await startCast();
    await page.keyboard.down('c');
    const at199 = await snap();
    assert.deepEqual(at199, quiet, event + ': +199 ms');
    await advance(240);
    const heldPastExpiry = await snap();
    assert.deepEqual(heldPastExpiry, quiet, event + ': suppressed gesture must stay suppressed beyond expiration');
    await page.keyboard.up('c');
    await release();
    await startCast();
    assert.equal((await snap()).held, true, event + ': fresh gesture');
    await advance(34);
    await release();
    const after = await snap();
    assert.ok(after.casts > expected && !after.held, event + ': no usable fresh cast ' + JSON.stringify(after));
    checks.push({ event, immediate: immediate.casts - expected, at199: at199.casts - expected,
      heldPastExpiry: heldPastExpiry.casts - expected, freshCasts: after.casts - expected });
    await page.evaluate(() => window.__GAME_API__.stepTicks(25));
  }

  async function checkDialog() {
    const preModal = (await snap()).casts;
    await page.keyboard.press('j');
    assert.ok(await page.locator('#compendiumModal').isVisible());
    await advance(236);
    await page.keyboard.press('j');
    assert.ok(!await page.locator('#compendiumModal').isVisible());
    const modalClosed = await now();
    await advance(17); // Touch controls reappear on the next HUD frame.
    await check('keyboard dialog dismissal', modalClosed, preModal);
  }

  await page.evaluate(() => window.__GAME_API__.setLightingBackend('legacy'));
  if (dialogOnly) {
    await click('#hubStart');
    await page.locator('.floor-loading').waitFor({state:'detached'});
    await advance(17);
    await advance(240);
    await checkDialog();
    assert.deepEqual(errors, []);
    await ctx.close();
    return { viewport, mobile, checks, errors };
  }
  await click('#hubUtility');
  await page.locator('#hubSeed').fill(seed);
  await click('#hubRun button[type=submit]');
  await page.locator('.floor-loading').waitFor({state:'detached'});
  const starter = await now();
  await click('[data-starter-kit=oil]');
  await advance(17);
  assert.ok(!await page.locator('#runKitPicker').isVisible());
  await check('starter', starter, 0);

  await page.evaluate(() => {
    const d = window.__MININOITA__.dungeon;
    d.wizard.player.reset(d.layout.exit.x, d.layout.exit.y);
    window.__GAME_API__.stepTicks(1);
  });
  await advance(17);
  if (mobile) await click('#touch-controls [data-touch-id=interact]');
  else await page.keyboard.press('e');
  assert.equal(await page.locator('#rewardGrid button').count(), 3);
  await click('#rewardGrid button:first-child');
  const preFloor = (await snap()).casts;
  await click('#descendFloor');
  if (mobile) {
    assert.ok(await page.locator('#shrineLoading').isVisible());
    for (let i = 0; i < 3; i++) await advance(17);
  }
  await page.locator('.floor-loading').waitFor({state:'detached'});
  const shrine = await now();
  await advance(17);
  assert.equal(await page.evaluate(() => window.__MININOITA__.dungeon.run.floor), 2);
  assert.ok(!await page.locator('#dungeonRest').isVisible());
  await check('shrine', shrine, preFloor);

  const preHud = (await snap()).casts;
  await page.keyboard.down('c');
  assert.ok((await snap()).held);
  await click(mobile ? '#touch-controls [data-touch-id=wand1]' : '#wandSlots button:first-child');
  await page.keyboard.up('c');
  await check('wand HUD cancels keyboard', await now(), preHud);

  const preFocus = (await snap()).casts;
  await startCast();
  assert.ok((await snap()).held);
  await page.evaluate(() => window.dispatchEvent(new FocusEvent('focus')));
  await release();
  await check('window focus event cancels held pointer', await now(), preFocus);

  await checkDialog();
  const prePause = (await snap()).casts;
  await click(mobile ? '#touch-controls [data-touch-id=pause]' : '#hubPause');
  await advance(221);
  assert.equal(await page.evaluate(() => document.elementFromPoint(8, 80)?.id), 'hubPauseLayer');
  if (mobile) await page.touchscreen.tap(8, 80);
  else await page.mouse.click(8, 80);
  const backdrop = await now();
  await advance(17);
  assert.ok(!await page.locator('#hubPauseLayer').isVisible());
  await check('pause backdrop', backdrop, prePause);

  if (mobile) {
    // Hold below the threshold, then press a different HUD button with another finger.
    const first = await center(cast);
    const second = { ...await center('#touch-controls [data-touch-id=wand1]'), id: 2 };
    const before = await snap();
    await touch('touchStart', first);
    await advance(100);
    await touch('touchStart', first, second);
    await advance(300);
    await touch('touchEnd');
    assert.deepEqual(await snap(), before, 'HUD action must cancel a pending cast timer');
  }
  assert.deepEqual(errors, []);
  await ctx.close();
  return { viewport, mobile, checks, errors };
}

let browser;
try {
  browser = await chromium.launch({
    executablePath: tools.audioBrowser(chromium),
    args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  const results = [];
  for (const mobile of dialogOnly ? [true] : [false, true]) {
    results.push(await run(browser, mobile));
    console.log(JSON.stringify(results.at(-1)));
  }
  if (process.argv[2]) await writeFile(process.argv[2],
    JSON.stringify({ browser: browser.version(), scope: dialogOnly ? 'mobile-dialog' : 'full',
      seed: dialogOnly ? undefined : seed, results }, null, 2) + '\n');
} finally {
  await browser?.close();
  await server.close();
}
