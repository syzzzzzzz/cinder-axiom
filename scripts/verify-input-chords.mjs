// Browser acceptance against actual dist or the unpacked APK's assets/public.
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import tools from './audio-browser.cjs';

const dist = process.env.FLOW_DIST || 'dist';
const seed = 'AUDIT-PLAIN';
const tag = (name, data) => console.log('INPUT_CHORDS', name, JSON.stringify(data));
const state = page => page.evaluate(() => {
  const s = window.__MININOITA__;
  const { wizard: w, dungeon: d } = s, p = w.player, v = d.camera;
  const touch = document.querySelector('#touch-controls'), vis = visualViewport;
  return {
    floor: d.run.floor, biome: d.run.biomeId, sandboxed: Boolean(d.run.isSandboxed),
    x: p.x, y: p.y, vx: p.vx, vy: p.vy, grounded: p.grounded, dead: p.dead,
    diving: p.diving, kicking: p.kicking, rolling: p.rolling, stamina: p.stamina, tick: p.ticks,
    held: { move: w.input.touchAxis, thrust: w.input.thrust, cast: w.casting, down: w.input.dive },
    controls: touch.dataset.mode, field: touch.querySelector('[data-touch-id=interact]').dataset.field,
    casts: w.wands.casts, payload: w.wands.slots[w.wands.selected]?.rig?.PAYLOAD,
    reload: d.run.parts?.reload ? { ...d.run.parts.reload } : null,
    layout: [innerWidth, innerHeight, scrollX, scrollY, vis.scale, vis.offsetLeft, vis.offsetTop, v.width, v.height],
    maxFingers: window.chordInput.maxFingers, cancels: window.chordInput.cancels,
  };
});
const touchButton = id => '#touch-controls [data-touch-id=' + id + ']';

async function point(page, selector, id) {
  const bounds = await page.locator(selector).boundingBox();
  assert.ok(bounds && bounds.width > 0 && bounds.height > 0, selector + ' is not visible');
  return { x: Math.round(bounds.x + bounds.width / 2), y: Math.round(bounds.y + bounds.height / 2), id };
}
async function advance(page, frames = 1) {
  for (let i = 0; i < frames; i++) await page.clock.fastForward(18);
}
async function until(page, label, condition, frames = 90) {
  let value;
  for (let i = 0; i < frames; i++) {
    value = await state(page);
    if (condition(value)) return value;
    assert.equal(value.dead, false, label + ': character died');
    await advance(page);
  }
  assert.fail(label + ': ' + JSON.stringify(value));
}

async function launch(browser, url, mobile) {
  const width = mobile ? 844 : 1280, height = mobile ? 390 : 720;
  const context = await browser.newContext({ viewport: { width, height },
    isMobile: mobile, hasTouch: mobile, deviceScaleFactor: mobile ? 2 : 1 });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  const errors = [];
  try {
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.addInitScript(() => {
      localStorage.setItem('cinder.onboarding.v1', 'done');
      const active = new Set();
      window.chordInput = { maxFingers: 0, cancels: 0 };
      addEventListener('pointerdown', e => {
        if (e.pointerType !== 'touch' || !e.isTrusted) return;
        active.add(e.pointerId);
        window.chordInput.maxFingers = Math.max(window.chordInput.maxFingers, active.size);
      }, true);
      addEventListener('pointerup', e => active.delete(e.pointerId), true);
      addEventListener('pointercancel', e => {
        if (active.delete(e.pointerId)) window.chordInput.cancels++;
      }, true);
    });
    const t0 = new Date('2026-01-01T00:00:00Z');
    await page.clock.install({ time: t0 });
    await page.clock.pauseAt(new Date(+t0 + 1000));
    await page.goto(url + '?skipBench=1' + (mobile ? '&native=android&touch=1' : ''));
    await page.waitForFunction(() => !!window.__GAME_API__);
    await page.evaluate(s => window.__GAME_API__.startRoguelike(s, { chooseKit: true }), seed);
    const kit = page.locator('#runKitPicker [data-starter-kit=oil]');
    if (mobile) await kit.tap();
    else await kit.click();
    await advance(page, 15);
    const entered = await until(page, 'stable genuine Depth 1', s =>
      s.floor === 1 && !s.sandboxed && (!mobile || s.controls === 'play') && s.grounded, 35);
    assert.equal(entered.biome, 'CORROSIVE');
    return { context, page, cdp, errors };
  } catch (error) {
    await context.close();
    throw error;
  }
}

async function mobileProfile(browser, url) {
  const { context, page, cdp, errors } = await launch(browser, url, true);
  const touch = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  try {
    const initial = await state(page);
    tag('MOBILE_BASE', initial);
    assert.equal(await page.locator(touchButton('dive')).isVisible(), false, 'no standalone down-slam button');
    const stick = await point(page, touchButton('stick'), 1);
    const jump = await point(page, touchButton('jump'), 2);
    const cast = await point(page, touchButton('cast'), 3);
    const interact = await point(page, touchButton('interact'), 4);
    const dash = await point(page, touchButton('dash'), 5);
    const reload = await point(page, '#riggingDock [data-rig=reload]', 6);
    const straight = { ...stick, x: stick.x - 48 };
    const down = { ...stick, y: Math.min(389, stick.y + 42), x: stick.x };
    // The CDP end event lists the contacts to release, not the remaining active contacts.
    // Omitting it would release *all* fingers and wouldn't exercise independent captures.
    await touch('touchStart', [stick, jump, cast]);
    const aim = { ...cast, x: cast.x - 43, y: cast.y - 36 };
    await touch('touchMove', [straight, jump, aim]);
    const triple = await state(page);
    assert.ok(triple.held.move < -.4 && triple.held.thrust && triple.held.cast,
      JSON.stringify(triple));
    assert.ok(triple.maxFingers >= 3);
    tag('TRUSTED_TRIPLE', triple);
    const moving = await until(page, 'simultaneous move, jump and next shot', s =>
      !s.grounded && s.x < initial.x - 2 && s.y < initial.y - 2 && s.casts > initial.casts, 40);
    await touch('touchEnd', [jump]);
    tag('SIMULTANEOUS_MOVEMENT', moving);
    const two = await state(page);
    assert.equal(two.held.thrust, false);
    assert.ok(two.held.move < -.4 && two.held.cast, JSON.stringify(two));
    await touch('touchEnd', [cast]);
    const one = await state(page);
    assert.ok(one.held.move < -.4 && !one.held.cast && !one.held.thrust, JSON.stringify(one));

    // Leave the actual spawn-terminal radius with the stick still captured, then settle for the combat chords.
    await until(page, 'leave the workbench with just the original stick captured',
      s => !s.field && Math.abs(s.x - initial.x) > 13, 45);
    await touch('touchEnd', [stick]);
    assert.ok(!(await state(page)).held.move);
    const landing = await until(page, 'grounded away from interaction / joy release', s => s.grounded && !s.field, 70);

    // Real gameplay air down + kick: the same context-free physical kick button must become a slam.
    await touch('touchStart', [stick, jump, cast]);
    await touch('touchMove', [stick, jump, aim]);
    tag('LANDED', landing);
    const airborne = await until(page, 'clearance for airborne chord', s => !s.grounded && s.y < landing.y - 5, 20);
    await touch('touchMove', [down, jump, aim]);
    // Chrome may coalesce the move until the next compositor frame. Keep game time frozen.
    let aimingDown = await state(page);
    for (let i = 0; !aimingDown.held.down && i < 30; i++) {
      await page.waitForTimeout(16);
      aimingDown = await state(page);
    }
    assert.equal(aimingDown.tick, airborne.tick);
    assert.ok(aimingDown.held.down && aimingDown.held.cast && aimingDown.held.thrust, JSON.stringify(aimingDown));
    await touch('touchStart', [down, jump, aim, interact]);
    const slammed = await state(page);
    assert.ok(slammed.diving && !slammed.kicking && slammed.held.cast, JSON.stringify(slammed));
    await touch('touchEnd', [interact, jump, stick, cast]);
    const afterSlam = await until(page, 'slam completes with clean independent release',
      s => s.grounded && !s.diving, 40);

    // Reverse order: the same trusted touches separated by 80 ms of input-clock time.
    // The virtual clock controls this boundary; this does not claim a handset latency measurement.
    await touch('touchStart', [stick, jump]);
    await until(page, 'airborne for reverse chord', s => !s.grounded && s.y < afterSlam.y - 6, 30);
    await touch('touchStart', [stick, jump, interact]);
    const pendingKick = await state(page);
    assert.ok(!pendingKick.kicking && !pendingKick.diving, JSON.stringify(pendingKick));
    await page.clock.fastForward(80);
    await touch('touchMove', [down, jump, interact]);
    for (let i = 0; i < 30 && !(await state(page)).held.down; i++) await page.waitForTimeout(16);
    const reverseSlam = await state(page);
    assert.ok(reverseSlam.diving && !reverseSlam.kicking, JSON.stringify(reverseSlam));
    tag('REVERSE_CHORD_80MS', reverseSlam);
    await touch('touchEnd', [interact, jump, stick]);
    await until(page, 'reverse slam lands', s => s.grounded && !s.diving, 50);

    // Slide + kick is an actual kick during the roll, not a queued standalone kick after the roll end.
    await touch('touchStart', [stick, cast, dash]);
    await touch('touchMove', [straight, aim, dash]);
    const slide = await state(page);
    assert.ok(slide.rolling && slide.held.cast && slide.held.move < -.4, JSON.stringify(slide));
    await touch('touchEnd', [dash]);
    await touch('touchStart', [straight, aim, interact]);
    const slideKick = await state(page);
    assert.ok(slideKick.kicking && slideKick.held.cast, JSON.stringify(slideKick));
    // Cartridge button must not cancel the other held contacts; the normal timed reload can suppress
    // shots while swapping, then the uninterrupted aim/cast gesture must fire the new cartridge.
    await touch('touchEnd', [interact]);
    await touch('touchStart', [straight, aim, reload]);
    await touch('touchEnd', [reload]);
    tag('BOTH_CHORDS', { slammed, slideKick });
    const during = await state(page);
    assert.ok(during.reload && during.reload.target !== slideKick.payload && during.held.move < -.4,
      JSON.stringify(during));
    const loaded = await until(page, 'reload completes under live input',
      s => !s.reload && s.payload !== during.payload);
    assert.equal(loaded.payload, during.reload.target);
    assert.ok(loaded.held.move < -.4 && loaded.held.cast, JSON.stringify(loaded));
    const nextCast = await until(page, 'same still-held cast resumes with the new payload',
      s => s.casts > loaded.casts);
    await touch('touchEnd', [cast]);
    let cleanup = await state(page);
    assert.ok(!cleanup.held.cast && cleanup.held.move < -.4, JSON.stringify(cleanup));
    await touch('touchEnd', [stick]);
    cleanup = await state(page);
    assert.ok(!Object.values(cleanup.held).some(Boolean), JSON.stringify(cleanup));
    assert.deepEqual(cleanup.layout, initial.layout, 'multi-finger input must not pinch zoom, scroll, or resize');
    assert.equal(cleanup.cancels, 0);
    assert.deepEqual(errors, []);
    const result = { width: 844, height: 390, seed, initial, triple, moving, two, one, landing, airborne,
      slammed, reverseSlam, slide, slideKick, during, loaded, nextCast, cleanup, errors };
    tag('MOBILE_PASS', result);
    return result;
  } finally { await context.close(); }
}

async function defaultKicks(browser, url) {
  const { context, page, errors } = await launch(browser, url, false);
  try {
    // The virtual clock is paused. No frame, timeout or keyup can rescue a delayed press.
    const before = await state(page);
    await page.keyboard.down('f');
    const ground = await state(page);
    assert.equal(ground.tick, before.tick);
    assert.ok(ground.kicking && !ground.rolling);
    await page.keyboard.up('f');
    await advance(page, 22);
    await page.keyboard.down('Shift');
    const dash = await state(page);
    await page.keyboard.down('f');
    const sweep = await state(page);
    assert.equal(sweep.tick, dash.tick);
    assert.ok(dash.rolling && !dash.kicking && sweep.kicking && sweep.rolling);
    await page.keyboard.up('f');
    await page.keyboard.up('Shift');
    await advance(page, 24);
    await until(page, 'settled after dash', s => s.grounded);
    await page.keyboard.down('w');
    await until(page, 'jump before slam', s => !s.grounded && s.vy < 0);
    await page.keyboard.up('w');
    await page.keyboard.down('f');
    const pending = await state(page);
    assert.ok(!pending.kicking && !pending.diving);
    await page.clock.fastForward(40);
    // This seeded jump crosses a chest. An interaction must not swallow the down gesture.
    const nearby = () => page.evaluate(() => window.__MININOITA__.dungeon.chestNearby);
    const chest = await nearby();
    assert.ok(chest >= 0);
    await page.keyboard.down('ArrowDown');
    assert.equal(await nearby(), chest);
    const slam = await state(page);
    assert.ok(slam.diving && !slam.kicking, JSON.stringify({ pending, slam }));
    await page.keyboard.up('ArrowDown');
    await page.keyboard.up('f');
    assert.deepEqual(errors, []);
    return { groundTick: ground.tick, sweepTick: sweep.tick, slamDelayMs: 40 };
  } finally { await context.close(); }
}

async function desktopProfile(browser, url) {
  const defaults = await defaultKicks(browser, url);
  tag('DEFAULT_KICKS', defaults);
  const { context, page, errors } = await launch(browser, url, false);
  try {
    tag('DESKTOP_BASE', await state(page));
    const bind = page.locator('#desktopControls');
    const open = async () => {
      await page.keyboard.press('Escape');
      await bind.locator('summary').click();
    };
    await open();
    await bind.locator('[data-capture-bind=cast]').click();
    await page.keyboard.down('Shift');
    await page.locator('#bindingCapturePad').click();
    await page.keyboard.up('Shift');
    const cast = await bind.locator('select[data-bind=cast]').inputValue();
    assert.equal(cast, 'MouseLeft+ShiftLeft');
    await bind.locator('[data-capture-bind=slam]').click();
    await page.keyboard.down('s');
    await page.keyboard.down('Space');
    await page.keyboard.up('Space');
    await page.keyboard.up('s');
    const slam = await bind.locator('select[data-bind=slam]').inputValue();
    assert.equal(slam, 'KeyS+Space');
    const values = await page.evaluate(() => JSON.parse(localStorage.getItem('cinder.controls.v1')));
    assert.equal(values.cast, cast);
    assert.equal(values.slam, slam);
    await page.keyboard.press('Escape');
    await advance(page, 16);

    // The remap must take precedence over the standalone Shift roll.
    const target = await point(page, '#world', 1);
    await page.mouse.move(target.x, target.y);
    const base = await state(page);
    await page.keyboard.down('Shift');
    let current = await state(page);
    assert.equal(current.held.cast, false);
    assert.equal(current.rolling, false);
    await page.clock.fastForward(44);
    await page.mouse.down();
    current = await state(page);
    assert.equal(current.held.cast, true, JSON.stringify(current));
    assert.equal(current.rolling, false, JSON.stringify(current));
    const shot = await until(page, 'configured Shift + mouse chord actually casts', s => s.casts > base.casts, 18);
    await page.keyboard.up('Shift');
    const released = await state(page);
    assert.equal(released.held.cast, false);
    await page.mouse.up();

    await page.keyboard.down('w');
    const airborne = await until(page, 'keyboard jump gives air-slam clearance',
      s => !s.grounded && s.y < base.y - 5, 25);
    await page.keyboard.up('w');
    await page.keyboard.down('s');
    await page.clock.fastForward(45);
    await page.keyboard.down('Space');
    const slammed = await until(page, 'configured S + Space chord actually slams', s => s.diving, 8);
    assert.equal(slammed.held.thrust, false);
    await page.keyboard.up('s');
    await page.keyboard.up('Space');

    // Settings are read back by a fresh page/context initialization, not just an in-memory select.
    await page.reload();
    await page.waitForFunction(() => !!window.__GAME_API__);
    assert.equal(await bind.locator('select[data-bind=cast]').inputValue(), cast);
    assert.equal(await bind.locator('select[data-bind=slam]').inputValue(), slam);
    assert.deepEqual(errors, []);
    const result = { width: 1280, height: 720, seed, defaults, cast, slam, base, shot, released, airborne, slammed, errors };
    tag('DESKTOP_PASS', result);
    return result;
  } finally { await context.close(); }
}

const server = await preview({ build: { outDir: dist }, preview: { host: '127.0.0.1', port: 0 } });
let browser;
try {
  browser = await chromium.launch({ executablePath: tools.audioBrowser(chromium),
    args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const url = server.resolvedUrls.local[0], data = { dist, browser: browser.version(), failures: [] };
  for (const [profile, verify] of [['mobile', mobileProfile], ['desktop', desktopProfile]]) {
    if (process.env.CHORD_VIEW && profile !== process.env.CHORD_VIEW) continue;
    try { data[profile] = await verify(browser, url); }
    catch (error) {
      data.failures.push({ profile, message: String(error), stack: error.stack });
      console.error(profile, error);
    }
  }
  if (process.argv[2]) await writeFile(process.argv[2], JSON.stringify(data, null, 2) + '\n');
  assert.deepEqual(data.failures.map(failure => failure.profile), []);
  assert.ok(data.mobile || data.desktop);
} finally {
  await browser?.close();
  await new Promise(done => server.httpServer.close(done));
}
