// Chromium production touch integration, not Android device certification or a timing benchmark.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import tools from './audio-browser.cjs';

const output = process.argv[2] || 'artifacts/phase16-touch.json';
const server = await preview({
  build: { outDir: process.env.TOUCH_DIST || 'dist' },
  preview: { host: '127.0.0.1', port: 0, open: false },
});
const errors = [], seed = 'GRAMMAR-BLIND-14';
const key = id => '#touch-controls [data-touch-id="' + id + '"]';
async function geometry(page) {
  const rows = await page.locator('#touch-controls [data-touch-id]').evaluateAll(es =>
    es.filter(e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden').map(e => {
      const { x, y, width: w, height: h } = e.getBoundingClientRect();
      const hit = document.elementFromPoint(x + w/2, y + h/2);
      return { id: e.dataset.touchId, x, y, w, h, hit: e.contains(hit) };
    }));
  const { width, height } = page.viewportSize();
  for (const a of rows) {
    assert.ok(a.hit && a.x >= 0 && a.y >= 0 && a.x + a.w <= width && a.y + a.h <= height, JSON.stringify(a));
    for (const b of rows) if (a !== b) {
      assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y,
        JSON.stringify([a,b]));
    }
  }
  return rows;
}
async function run(browser, width, height) {
  const ctx = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage(), cdp = await ctx.newCDPSession(page);
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  const initial = new Date('2026-01-01T00:00:00Z');
  await page.clock.install({ time: initial });
  await page.clock.pauseAt(new Date(+initial + 1000));
  await page.addInitScript(() => {
    window.fingers = [];
    window.losses = [];
    window.addEventListener('pointerdown', e => window.fingers.push([e.pointerId, e.target]), true);
    window.addEventListener('lostpointercapture', e => window.losses.push(e.pointerId), true);
  });
  await page.goto(server.resolvedUrls.local[0] + '?skipBench=1');
  const touch = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  const advance = async (n = 1) => { for (let i = 0; i < n; i++) await page.clock.fastForward(17); };
  const at = async (selector, id = 1) => {
    const r = await page.locator(selector).boundingBox();
    assert.ok(r, selector);
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, id };
  };
  const tap = async p => { await touch('touchStart', p); await touch('touchEnd'); };
  const press = async id => tap(await at(key(id)));
  const snap = () => page.evaluate(() => {
    const { wizard: w, sim, dungeon: d } = window.__MININOITA__, p = w.player;
    return { ticks: sim.ticks, x: p.x, y: p.y, roll: p.rolling, kick: p.kicking, dive: p.diving,
      axis: w.input.touchAxis, thrust: w.input.thrust, jet: p.jetting, casting: w.casting,
      casts: w.wands.casts, tap: w.fireTap, grounded: p.grounded, sandboxed: d.run.isSandboxed,
      controls: document.querySelector('#touch-controls').dataset.mode };
  });
  const plaque = await page.evaluate(async seed => {
    const api = window.__GAME_API__;
    await api.startRoguelike(seed, { biomeId: 'MINES', starterKit: 'oil' });
    const d = window.__MININOITA__.dungeon, q = d.tower.plaque, p = d.wizard.player;
    if (!q || q.biome !== 'MINES' || !d.tower.validation.valid) throw Error('Invalid generated landing');
    // Only initial placement; no AI, archive, interaction or movement flags touched.
    p.x = q.x - 9 - p.width / 2;
    p.y = q.y + 7 - p.height;
    api.setPaused(false);
    return q;
  }, seed);
  await advance(3);
  const controls = await geometry(page);
  assert.ok(controls.length >= 12, JSON.stringify(controls));
  await press('interact');
  assert.ok(await page.locator('.lore-plaque').isVisible());
  const title = await page.locator('.lore-title').innerText();
  assert.match(title, /勘探残牌/);
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('mininoita_lore_v1'))), ['MINES']);
  await press('interact');
  await advance();
  assert.ok(!await page.locator('.lore-plaque').isVisible());
  const before = await snap();
  await press('kick');
  const kick = await snap();
  assert.ok(!before.kick && kick.kick, JSON.stringify(kick));
  // Leave the 200ms UI guard before the deliberate three-finger gesture.
  await page.clock.fastForward(205);
  const a = await at(key('stick')), b = await at(key('jump'), 2), c = await at(key('cast'), 3);
  await touch('touchStart', a);
  await touch('touchStart', a, b);
  await touch('touchStart', a, b, c);
  await touch('touchMove', { ...a, x: a.x + 38 }, b, { ...c, x: c.x - 35, y: c.y - 32 });
  await advance(8);
  const active = await snap();
  assert.ok(active.axis > 0 && active.thrust && active.jet && active.casting, JSON.stringify(active));
  assert.ok(active.x > before.x && active.y < before.y && active.casts > before.casts, JSON.stringify(active));
  await touch('touchCancel');
  const released = await snap();
  assert.ok(!released.axis && !released.thrust && !released.casting && !released.tap, JSON.stringify(released));
  await press('dive');
  const dive = await snap();
  assert.ok(dive.dive, JSON.stringify(dive));
  for (let i = 0; i < 30 && !(await snap()).grounded; i++) await advance();
  const landed = await snap();
  assert.ok(landed.grounded && !landed.dive, JSON.stringify(landed));
  await press('dash');
  const roll = await snap();
  assert.ok(roll.roll, JSON.stringify(roll));
  for (let i = 0; i < 40 && (await snap()).roll; i++) await advance();
  assert.ok(!(await snap()).roll);
  await press('pause');
  await advance();
  assert.ok(await page.locator('#hubPauseLayer').isVisible());
  await tap(await at('#hubResume'));
  await advance(3);
  assert.ok(!await page.locator('#hubPauseLayer').isVisible());
  const resume = await snap();
  assert.ok(resume.ticks > roll.ticks && !resume.sandboxed);
  await press('sandbox');
  await advance(2);
  assert.ok(await page.locator('#hubDrawer').isVisible());
  const tools = await geometry(page);
  assert.ok(!await page.locator(key('cast')).isVisible());
  const point = await page.evaluate(() => {
    const canvas = document.querySelector('#world'), r = canvas.getBoundingClientRect();
    for (const fy of [.28, .4, .15, .52]) for (const fx of [.5, .4, .62, .3]) {
      const x = r.x + r.width * fx, y = r.y + r.height * fy;
      if (document.elementFromPoint(x, y) === canvas) return { x, y, id: 1 };
    }
    throw Error('No drawable area ' + JSON.stringify(r));
  });
  await tap(point);
  await advance();
  const painted = await snap();
  assert.ok(painted.controls === 'tools' && painted.sandboxed && painted.casts === resume.casts);
  await press('sandbox');
  await advance(2);
  assert.ok(!await page.locator('#hubDrawer').isVisible());
  assert.ok(await page.locator(key('cast')).isVisible());
  assert.equal((await snap()).controls, 'play');
  await page.clock.fastForward(205); // Drawer close must not leak into the next cast.
  // The headless shell does not send visibilitychange on freeze. Test Chromium capture loss
  // directly and the Android bridge event separately; this does not claim device background testing.
  await page.evaluate(() => { window.fingers.length = window.losses.length = 0; });
  await touch('touchStart', a, b, c);
  await touch('touchMove', { ...a, x: a.x + 36 }, { ...b, y: b.y + 4 }, { ...c, x: c.x - 36 });
  assert.ok((await snap()).casting);
  await page.evaluate(() => {
    for (const [id, el] of window.fingers) el.closest('button').releasePointerCapture(id);
  });
  await touch('touchMove', { ...a, x: a.x + 39 }, { ...b, y: b.y - 3 }, { ...c, x: c.x - 41 });
  const losses = await page.evaluate(() => window.losses);
  const resumed = await snap();
  assert.ok(losses.length === 3 && !resumed.axis && !resumed.thrust && !resumed.casting && !resumed.tap,
    JSON.stringify({ losses, resumed }));
  await touch('touchEnd');
  await touch('touchStart', a, b, c);
  await touch('touchMove', { ...a, x: a.x + 36 }, { ...b, y: b.y + 4 }, { ...c, x: c.x - 36 });
  assert.ok((await snap()).casting);
  await page.evaluate(() => window.dispatchEvent(new Event('mininoita:native-pause')));
  await touch('touchEnd');
  await advance();
  const bridgePaused = await snap();
  assert.ok(!bridgePaused.axis && !bridgePaused.thrust && !bridgePaused.casting && !bridgePaused.tap);
  assert.ok(await page.locator('#hubPauseLayer').isVisible());
  await tap(await at('#hubResume'));
  await advance();
  await page.evaluate(() => {
    const api = window.__GAME_API__;
    api.setMode('SANDBOX');
    api.loadPreset(0);
    api.setPaused(true);
  });
  await advance(3);
  const freeTools = await geometry(page);
  assert.ok(freeTools.some(r => r.id === 'drawer') && !freeTools.some(r => r.id === 'sandbox'));
  const stage = await at('#world');
  const pixels = () => page.evaluate(() => window.__MININOITA__.sim.world.mat.reduce((n,v) => n + Number(v !== 0), 0));
  const initialPixels = await pixels();
  await tap(stage);
  const deposited = (await pixels()) - initialPixels;
  assert.ok(deposited > 0, JSON.stringify(stage));
  const left = { ...stage, x: stage.x - 30 }, right = { ...stage, x: stage.x + 30, id: 2 };
  await touch('touchStart', left);
  await touch('touchStart', left, right);
  await touch('touchMove', { ...left, x: left.x - 34 }, { ...right, x: right.x + 34 });
  await touch('touchEnd');
  await advance();
  assert.equal(await pixels(), initialPixels + deposited);
  const zoom = Number(await page.locator('#touch-controls').getAttribute('data-zoom'));
  assert.ok(zoom > 1);
  const renderer = await page.evaluate(() => window.__GAME_API__.getRendererInfo());
  console.log(JSON.stringify({ width, height, active, title, painted, errors }));
  await ctx.close();
  return { width, height, renderer, plaque, title, controls, tools, before, kick, active, released,
    dive, landed, roll, resume, painted, backToPlay: true, losses, resumed, bridgePaused, freeTools, deposited, zoom };
}
let browser;
try {
  browser = await chromium.launch({ executablePath: tools.audioBrowser(chromium),
    args: ['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
  const landscape = await run(browser, 844, 390), portrait = await run(browser, 390, 844);
  assert.deepEqual(errors, []);
  const report = { passed: true, seed, browser: browser.version(), landscape, portrait, errors };
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, JSON.stringify(report, null, 2) + '\n');
} finally {
  await browser?.close();
  await server.close();
}
