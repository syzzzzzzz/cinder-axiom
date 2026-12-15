// Check the actual signed-package web assets or production dist, never a fixture DOM.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import tools from './audio-browser.cjs';

const dist = process.env.FLOW_DIST || 'dist';
const output = resolve(process.argv[2] || 'artifacts/sprint1-hud');
const profiles = [[844, 390, true], [915, 412, true], [1280, 720, false]];
const seed = 'AUDIT-PLAIN';
const knownHUD = '#wizardHUD,#tacticalMapDock,#mobileFieldHint,#mobileDepthCue,#mobileGold,#onboarding,' +
  '#discoveryToast,#wayfinder,#gearComparison,#portalHint';
const foreign = '#qaBug,[data-audio-controls],#mix-control,.mix-control, #scienceLegend,#legend,#hubDrawerToggle,.lore-top';
const clearPanel = '#hubDrawer,#wizardHUD,#tacticalMapDock,#riggingDock,#dungeonBar,#hubPauseLayer,#qaRecorder,' +
  '#puzzlePanel,#puzzleTop,#debugPanel,#labPanel,#notice';

const overlap = (a, b) => a.left < b.right && b.left < a.right &&
  a.top < b.bottom && b.top < a.bottom;
const fits = (r, w, h) => r.left >= -0.01 && r.top >= -0.01 && r.right <= w + 0.01 && r.bottom <= h + 0.01;

async function metrics(page) {
  return page.evaluate(({ knownHUD, foreign, clearPanel }) => {
    const seen = el => {
      if (!el?.getClientRects().length ||
          !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false;
      const r = el.getBoundingClientRect(), style = getComputedStyle(el);
      return r.width > 1 && r.height > 1 && +style.opacity >= 0.01;
    };
    const row = el => {
      const r = el.getBoundingClientRect(), css = getComputedStyle(el);
      const rgb = css.backgroundColor.match(/[\d.]+/g)?.map(Number) ?? [];
      const alpha = (rgb[3] ?? 1) * Number(css.opacity);
      const ink = (el.innerText ?? el.textContent).trim();
      return { name: el.id || el.dataset.touchId || el.dataset.rig || el.getAttribute('aria-label') ||
        (ink || el.tagName).slice(0, 38), text: ink.slice(0, 80),
        ...r.toJSON(), font: Number.parseFloat(css.fontSize), alpha, opacity: Number(css.opacity),
        scrollW: el.scrollWidth, clientW: el.clientWidth, position: css.position,
        pointer: css.pointerEvents };
    };
    const buttonNodes = [...document.querySelectorAll('button,[role=button]')].filter(seen);
    const hudNodes = [...document.querySelectorAll(knownHUD)].filter(seen);
    const independent = [...new Set([...buttonNodes, ...hudNodes])]
      .filter(n => !hudNodes.some(other => other !== n && other.contains(n)) && !n.matches('#world'));
    const stage = row(document.querySelector('#world'));
    return { stage, hud: hudNodes.map(row), independent: independent.map(row), buttons: buttonNodes.map(row),
      rails: [...new Set([...document.querySelectorAll(clearPanel), ...hudNodes])].filter(seen).map(row),
      foreign: [...document.querySelectorAll(foreign)].filter(seen).map(row),
      fontNodes: [...document.querySelectorAll(
        '#wizardHUD output,#mobileFieldHint,#mobileDepthCue,#mobileGold,#riggingDock button,#onboarding strong')]
        .filter(seen).map(row),
      depth: window.__MININOITA__.dungeon.run.floor,
      sandboxed: window.__MININOITA__.dungeon.run.isSandboxed };
  }, { knownHUD, foreign, clearPanel });
}

function verify(scene, width, height, mobile, state) {
  assert.equal(scene.depth, 1, JSON.stringify(scene));
  assert.equal(scene.sandboxed, false, 'Run must not be sandboxed');
  const get = n => scene.hud.find(q => q.name === n);
  for (const label of ['wizardHUD', 'tacticalMapDock'])
    assert.ok(get(label), label + ' is absent: ' + JSON.stringify(scene));
  for (const label of ['mobileGold'])
    if (mobile) assert.ok(get(label), label + ' is absent: ' + JSON.stringify(scene));
  if (!mobile) {
    assert.equal(scene.buttons.some(q => ['stick','jump','cast'].includes(q.name)), false,
      'Touch controls leaked onto desktop');
    return;
  }
  const outside = scene.independent.filter(r => !fits(r, width, height));
  const intersections = scene.independent.flatMap((a, i) =>
    scene.independent.slice(i + 1).filter(b => overlap(a, b)).map(b => [a.name, b.name]));
  const r = scene.stage;
  const middle = {
    left: Math.max(0, r.left) + Math.min(width, r.width) * .25,
    right: Math.min(width, r.right) - Math.min(width, r.width) * .25,
    top: Math.max(0, r.top) + Math.min(height, r.height) * .225,
    bottom: Math.min(height, r.bottom) - Math.min(height, r.height) * .225,
  };
  const centerBlocks = scene.rails.filter(q => q.alpha >= .55 && overlap(middle, q)).map(q => q.name);
  const cutText = scene.fontNodes.filter(q => q.scrollW > q.clientW + 2);
  const message = JSON.stringify({ width, height, state, outside, intersections, centerBlocks, cutText, scene });
  assert.deepEqual(outside, [], message);
  assert.deepEqual(intersections, [], message);
  assert.deepEqual(centerBlocks, [], message);
  assert.deepEqual(cutText, [], message);
  assert.ok(scene.buttons.length <= 9, message);
  for (const name of ['stick', 'cast', 'jump', 'dash', 'pause', 'reload'])
    assert.ok(scene.buttons.some(q => q.name === name), 'Missing ' + name + ':' + message);
  assert.deepEqual(scene.foreign, [], message);
  assert.equal(scene.buttons.some(q => /BUG|混音|沙盒/.test(q.name + ' ' + q.text)), false, message);
}

async function profile(browser, url, width, height, mobile) {
  const context = await browser.newContext({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile,
    deviceScaleFactor: mobile ? 2 : 1 });
  try {
    const page = await context.newPage(), errors = [];
    page.setDefaultTimeout(20000);
    const cdp = await context.newCDPSession(page);
    const capture = async name => {
      const png = await cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
      await writeFile(join(output, width + 'x' + height + '-' + name + '.png'), Buffer.from(png.data, 'base64'));
    };
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    const tap = selector => mobile ? page.locator(selector).tap() : page.locator(selector).click();
    await page.addInitScript(() => {
      localStorage.setItem('cinder.onboarding.v1', 'done');
      let sampled = false;
      const observer = new MutationObserver(rows => {
        const target = document.getElementById('mobileDepthCue');
        if (sampled || !target || target.hidden || !rows.some(row => row.target === target)) return;
        const bounds = target.getBoundingClientRect();
        if (bounds.width > 0 && bounds.height > 0)
          window.sprintDepthCue = { text: target.textContent, bounds: bounds.toJSON() };
        const active = target.getAnimations()[0];
        if (active && window.sprintDepthCue) {
          active.pause();
          active.currentTime = 400;
          sampled = true;
          observer.disconnect();
        }
      });
      observer.observe(document, { subtree: true, attributes: true, attributeFilter: ['hidden'] });
    });
    const t0 = new Date('2026-01-01T00:00:00Z');
    await page.clock.install({ time: t0 });
    await page.clock.pauseAt(new Date(+t0 + 1000));
    await page.goto(url + '?skipBench=1' + (mobile ? '&native=android&touch=1' : ''));
    await page.waitForFunction(() => !!window.__GAME_API__);
    await page.evaluate(async s => {
      const api = window.__GAME_API__;
      await api.startRoguelike(s, { chooseKit: true });
    }, seed);
    await tap('#runKitPicker [data-starter-kit=oil]');
    for (let i = 0; i < 7; i++) await page.clock.fastForward(34);
    console.log('STARTED', width, height, await page.evaluate(() => ({
      mode: document.body.dataset.mode,
      controls: document.querySelector('#touch-controls')?.dataset.mode,
      compact: document.querySelector('#touch-controls')?.dataset.compact,
      cue: document.querySelector('#mobileDepthCue')?.outerHTML,
    })));
    await page.waitForFunction(() => document.body.dataset.mode === 'ROGUELIKE' &&
      !document.querySelector('#runKitPicker').open && !document.querySelector('#wizardHUD').hidden);
    if (mobile) await page.waitForFunction(() => document.querySelector('#touch-controls').dataset.mode === 'play');
    // The actual loadout places the workshop by the entrance. Activate it through the real interaction binding.
    let entryCue = null;
    if (mobile) {
      entryCue = await page.evaluate(() => {
        const el = document.querySelector('#mobileDepthCue');
        const anim = el.getAnimations()[0];
        // Sample the authored animation's steady plate, not a race against two seconds of wall time.
        // This does not unhide or fade in absent game UI; hidden/empty/wrong animations still fail.
        if (anim) { anim.pause(); anim.currentTime = 400; }
        const inDOM = !el.hidden && Boolean(el.getClientRects().length);
        return { inDOM, opacity: Number(getComputedStyle(el).opacity), text: el.textContent,
          actualBounds: inDOM ? el.getBoundingClientRect().toJSON() : window.sprintDepthCue?.bounds };
      });
      assert.ok(entryCue.actualBounds && fits(entryCue.actualBounds, width, height) && /第 1 层/.test(entryCue.text),
        JSON.stringify(entryCue));
      if (entryCue.inDOM) assert.ok(entryCue.opacity >= .8, JSON.stringify(entryCue));
      console.log('ENTRY_CUE', width, entryCue);
    }
    const nearby = await metrics(page);
    console.log('INTERACTION', width, nearby.hud.map(q => [q.name, q.text]));
    verify(nearby, width, height, mobile, 'workshop hint');
    if (mobile) {
      const hint = nearby.hud.find(q => q.name === 'mobileFieldHint');
      assert.ok(hint && /改装|工坊|装配|工作台/.test(hint.text), JSON.stringify({ hint, nearby }));
      await page.clock.fastForward(17);
      await capture('interaction');
      await page.evaluate(() => document.querySelector('#mobileDepthCue').getAnimations()[0]?.play());
      const interact = nearby.buttons.find(q => q.name === 'interact' || /交互|工坊|装配/.test(q.text));
      assert.ok(interact, JSON.stringify(nearby));
      const x = (interact.left + interact.right) / 2, y = (interact.top + interact.bottom) / 2;
      await page.clock.resume();
      await page.touchscreen.tap(x, y);
    } else {
      await page.clock.resume();
      await page.keyboard.press('e');
    }
    await page.locator('#rigging-bench[open]').waitFor({ state: 'visible' });
    const bench = await page.locator('#rigging-bench').boundingBox();
    assert.ok(bench.x >= 0 && bench.y >= 0 && bench.x + bench.width <= width + 1 &&
      bench.y + bench.height <= height + 1, JSON.stringify(bench));
    await tap('#rigging-bench [data-rig-action=close]');
    await page.locator('#rigging-bench').waitFor({ state: 'hidden' });

    if (mobile) {
      const move = page.locator('#touch-controls [data-touch-id=stick]');
      await move.waitFor({ state: 'visible' });
      const stick = await move.boundingBox();
      assert.ok(stick, 'lost joystick after workshop');
      const finger = { x: stick.x + stick.width / 2, y: stick.y + stick.height / 2, id: 1 };
      const before = await page.evaluate(() => window.__MININOITA__.wizard.player.x);
      const touch = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
      await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now()) + 500));
      async function leave(direction, frames) {
        await touch('touchStart', [finger]);
        await touch('touchMove', [{ ...finger, x: Math.max(2, finger.x + 54 * direction) }]);
        try {
          for (let i = 0; i < frames; i++) {
            await page.clock.fastForward(34);
            if (await page.evaluate(start => Math.abs(window.__MININOITA__.wizard.player.x - start) > 12,
              before)) return true;
          }
          console.log('MOVEMENT_EDGE', width, direction, await page.evaluate(() => ({
            x: window.__MININOITA__.wizard.player.x, y: window.__MININOITA__.wizard.player.y,
            move: document.querySelector('#touch-controls').dataset.move,
            paused: window.__GAME_API__.getState().paused,
            hint: document.querySelector('#mobileFieldHint').textContent,
          })));
          return false;
        } finally { await touch('touchEnd', []); }
      }
      // Move in the actual corridor with the modal closed. A seed can put a wall to one side.
      assert.ok(await leave(-1, 18) || await leave(1, 46), 'Could not leave workshop with real joystick input');
      await page.clock.resume();
    }
    if (mobile) {
      const elapsed = await page.evaluate(() => {
        const el = document.querySelector('#mobileDepthCue');
        const anim = el.getAnimations()[0];
        const duration = anim?.effect.getTiming().duration;
        // Finish the real CSSAnimation to trigger its native animationend; don't toggle the product's DOM.
        if (anim) anim.finish();
        return { duration, hidden: el.hidden };
      });
      assert.ok(elapsed.hidden || elapsed.duration === 2000, JSON.stringify(elapsed));
      await page.locator('#mobileDepthCue').waitFor({ state: 'hidden', timeout: 7000 });
    }
    const inGame = await metrics(page);
    verify(inGame, width, height, mobile, 'normal after workshop and movement');
    await capture('normal');

    if (mobile) {
      const pause = inGame.buttons.find(q => q.name === 'pause');
      // Pause hides the tapped control on pointerdown. Let the actual touch dispatch complete.
      await page.touchscreen.tap((pause.left + pause.right) / 2, (pause.top + pause.bottom) / 2);
    } else await page.keyboard.press('Escape');
    await page.locator('#hubPauseLayer').waitFor({ state: 'visible' });
    const qa = page.locator('#qaBug');
    const recorder = await qa.count() > 0;
    if (process.env.SPRINT_EXPECT_QA !== undefined) assert.equal(recorder, process.env.SPRINT_EXPECT_QA === '1');
    if (recorder) {
      const contained = await qa.evaluate(el => !!el.closest('#hubPauseLayer'));
      assert.ok(contained, 'QA collection must be inside pause instead of a floating combat button');
      // If the trigger is in a folded section, unfold that section with normal UI input.
      const details = page.locator('#hubPauseLayer details:has(#qaBug) > summary');
      if (!await qa.isVisible() && await details.count()) await details.click();
      await qa.waitFor({ state: 'visible' });
      await tap('#qaBug');
      await page.locator('#qaRecorder').waitFor({ state: 'visible' });
    }
    assert.deepEqual(errors, []);
    return { width, height, mobile, entryCue, inGame, nearby, bench, recorder, errors };
  } finally { await context.close(); }
}

await mkdir(output, { recursive: true });
const server = await preview({ build: { outDir: dist }, preview: { host: '127.0.0.1', port: 0 } });
let browser;
try {
  browser = await chromium.launch({ executablePath: tools.audioBrowser(chromium),
    args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const results = [], failures = [];
  for (const [width, height, mobile] of profiles) {
    if (process.env.SPRINT_VIEW && String(width) !== process.env.SPRINT_VIEW) continue;
    try {
      const result = await profile(browser, server.resolvedUrls.local[0], width, height, mobile);
      results.push(result);
      console.log(JSON.stringify({ width, height, mobile, controls: result.inGame.buttons.map(x => x.name),
        interaction: result.nearby.hud.map(n => n.name), qaRecorderInPause: result.recorder, errors: result.errors }));
    } catch (error) {
      failures.push({ width, height, message: String(error), stack: error.stack });
      console.error(width, height, error);
    }
  }
  await writeFile(join(output, 'report.json'),
    JSON.stringify({ dist, browser: browser.version(), results, failures }, null, 2));
  assert.deepEqual(failures.map(f => [f.width, f.height]), []);
  assert.ok(results.length);
} finally { await browser?.close(); await new Promise(done => server.httpServer.close(done)); }
