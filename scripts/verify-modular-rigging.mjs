// Chromium rehearsal against the production bundle (also accepts extracted APK web assets).
// Only inventory is seeded for repeatability. No teleports, synthetic damage, or direct rig mutation.
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import tools from './audio-browser.cjs';

const seed = 'AUDIT-PLAIN';
const starter = { CHASSIS: 'jet', PAYLOAD: 'empty', FIELD_MOD: 'igniter', COUPLER: 'direct' };
const custom = { CHASSIS: 'rail', PAYLOAD: 'brine', FIELD_MOD: 'electrode', COUPLER: 'delay' };
const inventoryFixture = Object.fromEntries(Object.values(custom).map(id => [id, 1]));
const recipe = '潮汐一号';
const dock = '#riggingDock ';
const bench = '#rigging-bench';
const touchKey = id => '#touch-controls [data-touch-id="' + id + '"]';
const action = id => bench + ' [data-rig-action="' + id + '"]';

async function hudGeometry(page, mobile, status = false, loading = false) {
  const boxes = await page.evaluate(() => {
    const all = [
      '#wizardHUD', '#tacticalMapDock', '#touch-controls [data-touch-id]',
      '#riggingDock button', '#riggingDock progress', '#riggingDock [role=status]:not(:empty)',
    ];
    return [...document.querySelectorAll(all.join(','))].filter(n => n.getClientRects().length).map(n => {
      const { left, top, right, bottom, width, height } = n.getBoundingClientRect();
      const { rig, touchId } = n.dataset;
      const hit = n.contains(document.elementFromPoint(left + width / 2, top + height / 2));
      return { label: rig || touchId || n.id || n.getAttribute('role') || n.tagName,
        touchId, rig, hit, left, top, right, bottom, width, height };
    });
  });
  const view = page.viewportSize();
  const keys = boxes.filter(q => q.touchId);
  const compact = mobile && view.width > view.height;
  assert.ok(compact ? keys.length >= 6 && keys.length <= 8 : mobile ? keys.length >= 8 : !keys.length,
    JSON.stringify(keys));
  const expected = ['wizardHUD', 'tacticalMapDock', compact ? 'interact' : 'bench', 'reload'];
  if (status) expected.push('status');
  if (loading) expected.push('PROGRESS');
  for (const label of expected) assert.ok(boxes.some(q => q.label === label), label + ' is missing');
  for (const a of boxes) {
    assert.ok(a.width > 0 && a.height > 0 && a.top >= -.5 && a.bottom <= view.height + .5 &&
      a.left >= -.5 && a.right <= view.width + .5, 'Offscreen ' + JSON.stringify(a));
    if (a.rig || a.touchId) assert.ok(a.hit, 'Control obscured: ' + JSON.stringify(a));
    for (const b of boxes) {
      if (a === b || a.touchId && b.touchId) continue;
      const dx = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const dy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      assert.ok(dx <= .5 || dy <= .5, 'HUD overlap ' + JSON.stringify({ a, b }));
    }
  }
  return { controls: keys.length, dock: boxes.filter(b => b.rig).map(b => b.rig) };
}

async function play(ctx, mobile, issues, url) {
  const page = await ctx.newPage(), cdp = await ctx.newCDPSession(page);
  page.setDefaultTimeout(30000);
  page.on('pageerror', e => issues.push(e.message));
  page.on('console', m => { if (m.type() === 'error') issues.push(m.text()); });
  const start = new Date('2026-01-01T00:00:00Z');
  await page.clock.install({ time: start });
  await page.clock.pauseAt(new Date(+start + 1000));
  const step = async (n = 1, ms = 17) => {
    for (let i = 0; i < n; i++) await page.clock.fastForward(ms);
  };
  const launch = async () => {
    await page.goto(url + '?skipBench=1' + (mobile ? '&native=android&touch=1' : ''));
    await page.waitForFunction(() => !!window.__GAME_API__);
    await page.evaluate(async seed => {
      const api = window.__GAME_API__;
      api.setLightingBackend('legacy');
      await api.startRoguelike(seed, { biomeId: 'CORROSIVE', starterKit: 'oil' });
      api.setPaused(false);
    }, seed);
    await step(3);
  };
  const snapshot = () => page.evaluate(() => {
    const { wizard: w, dungeon: d } = window.__MININOITA__;
    const { x, y } = w.player, { world } = d.sim;
    let oil = 0;
    // Count actual local OIL pixels (MaterialProperties.OIL = 5), not a tooltip or requested payload.
    const cx = Math.floor(x), cy = Math.floor(y);
    for (let row = cy - 15; row <= cy + 28; row++) {
      for (let col = cx - 35; col <= cx + 35; col++) if (world.mat[row * world.width + col] === 5) oil++;
    }
    return { x, y, oil, ticks: d.sim.ticks, casts: w.wands.casts, held: w.casting, queued: w.fireTap,
      slots: w.wands.slots.map(q => q.rig), counts: d.run.parts.counts, reload: d.run.parts.reload ?? null };
  });
  const grant = () => page.evaluate(parts => {
    Object.assign(window.__MININOITA__.dungeon.run.parts.counts, parts);
  }, inventoryFixture);
  const center = selector => page.locator(selector).evaluate(el => {
    el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    const r = el.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
    const hit = document.elementFromPoint(x, y);
    if (!r.width || !el.contains(hit)) throw Error('Blocked: ' + el.outerHTML.slice(0, 90) +
      ' by ' + hit?.outerHTML.slice(0, 90));
    return { x, y, id: 1 };
  });
  const click = async selector => {
    const { x, y } = await center(selector);
    if (mobile) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
  };
  const press = key => click(action(key));
  const touch = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  const drag = async (id, dx, dy) => {
    const point = await center(touchKey(id));
    await touch('touchStart', point);
    await touch('touchMove', { ...point, x: point.x + dx, y: point.y + dy });
  };
  const fire = async () => {
    if (mobile) return drag('cast', -29, 25);
    const p = await page.evaluate(() => {
      const v = window.__GAME_API__.getState().viewport;
      const { x, y } = window.__MININOITA__.wizard.player;
      const r = document.querySelector('#world').getBoundingClientRect();
      return { x: r.left + (x - 26 - v.x) * r.width / v.width, y: r.top + (y + 31 - v.y) * r.height / v.height };
    });
    await page.mouse.move(p.x, p.y);
    await page.mouse.down();
  };
  const release = () => mobile ? touch('touchEnd') : page.mouse.up();
  const compact = mobile && page.viewportSize().width > page.viewportSize().height;
  const open = async () => {
    if (mobile) await click(compact ? touchKey('interact') + '[data-field=bench]' : dock + '[data-rig=bench]');
    else await page.keyboard.press('e');
    assert.ok(await page.locator(bench).isVisible(), 'Spawn interaction did not open the bench');
    const r = await page.locator(bench).boundingBox(), view = page.viewportSize();
    assert.ok(r.x >= -.5 && r.y >= -.5 && r.x + r.width <= view.width + .5 &&
      r.y + r.height <= view.height + .5, JSON.stringify(r));
  };
  const equip = async rig => {
    for (const [key, id] of Object.entries(rig)) {
      await click(bench + ' [data-part=' + id + ']');
      assert.equal(await page.locator(bench + ' [data-slot=' + key + ']').getAttribute('data-mounted'), id);
    }
    assert.deepEqual((await snapshot()).slots, [rig, {}]);
  };
  const testShot = async () => {
    const read = () => page.locator('#rig-preview').evaluate(c => {
      const img = c.getContext('2d').getImageData(0, 0, c.width, c.height);
      const hash = img.data.reduce((h, b) => Math.imul(h ^ b, 16777619), 2166136261) >>> 0;
      return { hash, ...Object.fromEntries(Object.entries(c.dataset).map(([k, v]) => [k, Number(v)])) };
    });
    const before = await read(), host = await snapshot();
    await press('test');
    await step(14, 65);
    const after = await read(), frozen = await snapshot();
    assert.equal(after.casts, 1);
    assert.ok(after.ticks >= 36);
    assert.notEqual(before.hash, after.hash);
    assert.equal(host.ticks, frozen.ticks, 'Independent trial must not advance dungeon');
    assert.equal(host.casts, frozen.casts);
    return after;
  };

  await launch();
  const initial = await snapshot();
  assert.deepEqual(initial.slots, [starter, {}]);
  assert.deepEqual(initial.counts, { jet: 1, empty: 1, igniter: 1, direct: 1, oil: 1 });
  const startHUD = await hudGeometry(page, mobile);
  await grant();
  await open();
  const baseTrial = await testShot();
  assert.ok(baseTrial.fire > 0, JSON.stringify(baseTrial));
  await equip(custom);
  const changedTrial = await testShot();
  assert.ok(changedTrial.peakCharge > 0 || changedTrial.hydrogen > 0, JSON.stringify(changedTrial));
  await page.locator('#rig-recipe-name').fill(recipe);
  await press('save');
  assert.match(await page.locator('.rig-feedback').textContent(), /已保存/);
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('cinder-axiom.parts.v1')));
  assert.deepEqual(stored.recipes, [{ name: recipe, rig: custom }]);
  assert.ok(!stored.known.includes('rail'), 'Recipes do not bank discoveries');
  await press('codex');
  assert.ok(await page.locator('.rig-codex [data-known=true]').count() >= 5);
  assert.ok(await page.locator('.rig-codex [data-known=false]').count() > 0);
  await press('shop');
  await equip(starter);
  await press('close');
  const quiet = async () => {
    const p = await snapshot();
    assert.ok(!p.casts && !p.held && !p.queued, 'UI input leaked: ' + JSON.stringify(p));
  };
  await step();
  await quiet();
  await fire();
  await quiet();
  await release();
  await step(1, 182); // +199ms
  await fire();
  await quiet();
  await step(1, 60);
  await quiet();
  await release();
  await fire();
  await step(2);
  await release();
  await step(5);
  const fresh = await snapshot();
  assert.equal(fresh.casts, 1, 'Only the fresh post-guard pointer can fire');
  assert.equal(fresh.oil, initial.oil);

  // Exit the safe radius by walking; do not inject a "field" boolean.
  if (mobile) await drag('stick', 48, 0);
  else await page.keyboard.down('d');
  for (let i = 0; i < 65 && (await snapshot()).x < initial.x + 45; i++) await step();
  if (mobile) await touch('touchEnd');
  else await page.keyboard.up('d');
  await step(3);
  const field = await snapshot();
  assert.ok(field.x >= initial.x + 40, JSON.stringify(field));
  let warning = '结构改装仅在工坊呈现';
  if (compact) {
    assert.ok(!await page.locator(dock + '[data-rig=bench]').isVisible(), 'No fixed bench button in the field');
    assert.notEqual(await page.locator(touchKey('interact')).getAttribute('data-field'), 'bench');
  } else {
    await click(dock + '[data-rig=bench]');
    warning = await page.locator(dock + '[role=status]').textContent();
    assert.match(warning, /需前往安全工坊.*圣山/);
  }
  assert.ok(!await page.locator(bench).isVisible());
  assert.deepEqual((await snapshot()).slots, [starter, {}]);
  await hudGeometry(page, mobile, !compact);
  if (mobile) await click(dock + '[data-rig=reload]');
  else await page.keyboard.press('r');
  await step(3);
  const during = await snapshot();
  assert.equal(during.reload?.target, 'oil');
  assert.equal(during.slots[0].PAYLOAD, 'empty');
  await hudGeometry(page, mobile, false, true);
  await step(23);
  const primed = await snapshot();
  assert.equal(primed.reload, null);
  assert.deepEqual(primed.slots, [{ ...starter, PAYLOAD: 'oil' }, {}]);
  const fieldHUD = await hudGeometry(page, mobile);
  await fire();
  await step(2);
  await release();
  let peakOil = 0;
  for (let i = 0; i < 12; i++) {
    peakOil = Math.max(peakOil, (await snapshot()).oil);
    await step();
  }
  const fired = await snapshot();
  assert.equal(fired.casts, fresh.casts + 1);
  assert.ok(peakOil > primed.oil, JSON.stringify({ primed, peakOil, fired }));

  // New document + new run: no mounted inventory may be duplicated by storage.
  await launch();
  await open();
  await press('recipes');
  const saved = bench + ' [data-apply="' + recipe + '"]';
  assert.ok(await page.locator(saved).isDisabled());
  await grant();
  await press('shop');
  await press('recipes');
  await click(saved);
  assert.deepEqual((await snapshot()).slots, [custom, {}]);
  await press('close');
  await step();
  assert.deepEqual(issues, []);
  return { startHUD, fieldHUD, baseTrial, changedTrial, guard: '17/199ms and held past expiry suppressed; fresh 1',
    field: { walk: field.x - initial.x, warning, payload: primed.slots[0].PAYLOAD, oilBefore: primed.oil, peakOil },
    recipe: { name: recipe, blockedWithoutParts: true, restored: true }, issues };
}

const server = await preview({
  build: { outDir: process.env.FLOW_DIST || 'dist' }, preview: { host: '127.0.0.1', port: 0, open: false },
});
let browser;
try {
  browser = await chromium.launch({
    executablePath: tools.audioBrowser(chromium),
    args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  const results = [];
  for (const [width, height, mobile] of [[390, 844, true], [844, 390, true], [1280, 720, false]]) {
    if (process.env.RIG_VIEW && +process.env.RIG_VIEW !== width) continue;
    const viewport = { width, height };
    const ctx = await browser.newContext({ viewport, hasTouch: mobile, isMobile: mobile,
      deviceScaleFactor: mobile ? 2 : 1 });
    try {
      const result = await play(ctx, mobile, [], server.resolvedUrls.local[0]);
      results.push({ viewport, mobile, ...result });
      console.log(JSON.stringify(results.at(-1)));
    } finally { await ctx.close(); }
  }
  if (process.argv[2]) await writeFile(process.argv[2],
    JSON.stringify({ chromium: browser.version(), renderer: 'SwiftShader', seed, inventoryFixture, results }, null, 2));
} finally {
  await browser?.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
