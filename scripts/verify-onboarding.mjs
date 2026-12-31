// Four interactions on a seeded production build. No position, inventory, reaction or guide writes.
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import tools from './audio-browser.cjs';

const key = 'cinder.onboarding.v1';
const touchId = id => '#touch-controls [data-touch-id=' + id + ']';
const dock = id => '#riggingDock [data-rig=' + id + ']';
const seed = process.env.U5_SEED || 'AUDIT-PLAIN';

async function run(ctx, mobile, url) {
  const page = await ctx.newPage(), cdp = await ctx.newCDPSession(page);
  const issues = [], steps = [];
  page.on('pageerror', err => issues.push(err.message));
  page.on('console', msg => { if (msg.type() === 'error') issues.push(msg.text()); });
  page.setDefaultTimeout(8000);
  const start = new Date('2026-01-01T00:00:00Z');
  await page.clock.install({ time: start });
  await page.clock.pauseAt(new Date(+start + 1000));
  const step = async (n = 1, ms = 17) => {
    while (n > 0) {
      const size = ms === 17 ? Math.min(n, 4) : 1;
      await page.clock.fastForward(ms * size);
      n -= size;
    }
  };
  const center = selector => page.locator(selector).evaluate(el => {
    el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    const r = el.getBoundingClientRect(), x = r.x + r.width/2, y = r.y + r.height/2;
    const hit = document.elementFromPoint(x, y);
    if (!r.width || !el.contains(hit)) throw Error('Blocked: ' + el.outerHTML.slice(0, 90) + ' by ' +
      hit?.outerHTML.slice(0, 90));
    return { x, y, id: 1 };
  });
  const tap = async selector => {
    const { x, y } = await center(selector);
    if (mobile) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
  };
  const launch = async () => {
    await page.goto(url + '?skipBench=1' + (mobile ? '&native=android&touch=1' : ''));
    await page.waitForFunction(() => !!window.__GAME_API__);
    await page.evaluate(() => window.__GAME_API__.setLightingBackend('legacy'));
    if(process.env.U5_DEFAULT==='1'){
      // Fixed seed, default production starter; no debug kit grant and no picker.
      await page.evaluate(seed=>window.__GAME_API__.startRoguelike(seed,{chooseKit:false,large:true}),seed);
    }else{
      await tap('#hubUtility');
      await page.locator('#hubSeed').fill(seed);
      await tap('#hubRun button[type=submit]');
      await tap('#runKitPicker [data-starter-kit=oil]');
    }
    await step(3);
    if (mobile && page.viewportSize().width > page.viewportSize().height) {
      // Playwright's virtual JS clock does not advance native CSS animations.
      const cue = page.locator('#mobileDepthCue');
      await cue.evaluate(el => el.getAnimations()[0]?.finish());
      await step(2);
      await cue.waitFor({ state: 'hidden' });
    }
  };
  const read = () => page.evaluate(key => {
    const { dungeon: d, wizard: { player: p, wands: w } } = window.__MININOITA__;
    const s = d.layout.spawn, g = document.querySelector('#onboarding'), world = d.sim.world;
    const dir = d.tower.openingDirection ?? 1, target = x => s.x + (dir === 1 ? x : 5 - x);
    let oil = 0, wood = 0, fire = 0, burningOil = 0;
    for (let y = s.y - 3; y < s.y + 12; y++) for (let x = 44; x <= 77; x++) {
      const index = y * world.width + target(x), m = world.mat[index];
      if (m === 5) oil++;
      if (m === 4) wood++;
      if (m === 10 || world.flags[index] & 2) fire++;
      if (m === 5 && world.flags[index] & 2) burningOil++;
    }
    const visible = n => !n.hidden && getComputedStyle(n).visibility === 'visible' &&
      n.getBoundingClientRect().width > 0 && n.getBoundingClientRect().height > 0;
    const warnings = [...document.querySelectorAll('.world-lettering [data-kind=warning]')]
      .filter(visible).map(n => n.textContent);
    const m = document.querySelector('#onboarding-target');
    const v = window.__GAME_API__.getState().viewport, targetX = s.x + 15 - v.x, targetY = s.y - 7 - v.y;
    let contactingFire = false;
    for (let y = Math.floor(p.y); y <= Math.ceil(p.y + p.height); y++)
      for (let x = Math.floor(p.x); x <= Math.floor(p.x + p.width); x++) {
        const i = y * world.width + x;
        if (world.mat[i] === 10 || world.flags[i] & 2) contactingFire = true;
      }
    const field = document.querySelector('[data-touch-id=interact]')?.dataset.field;
    const station = document.querySelector('#riggingDock [data-rig=bench]')?.textContent;
    return { warnings, contactingFire, burning: p.stains.burning, field, station,
      markerVisible: visible(m), terminalOnscreen:
      targetX >= 0 && targetX <= v.width && targetY >= 0 && targetY <= v.height,
      cause: p.lastDamageSource,
      dir, worldDx: p.x - s.x, dx: (p.x - s.x) * dir, dy: p.y - s.y, ground: p.grounded, hp: p.hp, casts: w.casts,
      material: w.slots[0].rig.PAYLOAD, guide: g.hidden ? null : Number(g.dataset.step),
      cue: document.body.dataset.guide, status: localStorage.getItem(key), oil, wood, fire, burningOil,
      tick: d.sim.ticks, reload: d.run.parts?.reload?.remaining ?? 0 };
  }, key);
  const check = async n => {
    const state = await read();
    assert.equal(state.guide, n, JSON.stringify(state));
    const info = await page.evaluate(() => {
      const band = document.querySelector('#onboarding'), r = band.getBoundingClientRect();
      const el = band.querySelector('strong');
      const conflicts = [];
      const hud = '#wizardHUD,#dungeonBar,#tacticalMapDock,#riggingDock,#touch-controls button';
      const top = '.lore-top .lore-entry,.lore-top .lore-note';
      for (const n of document.querySelectorAll(hud + ',' + top)) {
        const b = n.getBoundingClientRect();
        if (b.width && b.height && b.left < r.right && b.right > r.left && b.top < r.bottom && b.bottom > r.top)
          conflicts.push([n.id || n.dataset.touchId, b.toJSON(), r.toJSON()]);
      }
      return { text: el.textContent, size: parseFloat(getComputedStyle(el).fontSize), height: r.height,
        fits: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight &&
          band.scrollWidth <= band.clientWidth + 1, conflicts };
    });
    assert.deepEqual(info.conflicts, []);
    assert.ok(info.size >= 16 && info.height <= 32 && info.fits, JSON.stringify(info));
    steps.push({ step: n, text: info.text, size: info.size, height: info.height });
    return state;
  };
  const touch = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  async function move(side, ticks, jump = false, absolute = false) {
    if (!absolute) side *= await page.evaluate(() => window.__MININOITA__.dungeon.tower.openingDirection ?? 1);
    if (mobile) {
      const a = await center(touchId('stick')), pos = { ...a, x: a.x + side * 44 };
      await touch('touchStart', a);
      await touch('touchMove', pos);
      await step(ticks);
      if (jump) {
        const b = { ...await center(touchId('jump')), id: 2 };
        await touch('touchStart', pos, b);
        await step();
        // Lift both fingers together, then continue with the stick alone (CDP touchEnd is all-pointers).
        await touch('touchEnd');
        await touch('touchStart', a);
        await touch('touchMove', pos);
        await step(7);
      }
      await touch('touchEnd');
    } else {
      const code = side === 1 ? 'd' : 'a';
      await page.keyboard.down(code);
      await step(ticks);
      if (jump) {
        await page.keyboard.down('Space');
        await step();
        await page.keyboard.up('Space');
        await step(7);
      }
      await page.keyboard.up(code);
    }
  }
  async function shoot(dx, dy) {
    const pt = await page.evaluate(({ dx, dy }) => {
      const d = window.__MININOITA__.dungeon, { x, y } = d.layout.spawn;
      const tx = x + ((d.tower.openingDirection ?? 1) === 1 ? dx : 5 - dx);
      const p = window.__MININOITA__.wizard.player;
      const v = window.__GAME_API__.getState().viewport, r = document.querySelector('#world').getBoundingClientRect();
      return { x: r.x + (tx - v.x) * r.width / v.width, y: r.y + (y + dy - v.y) * r.height / v.height,
        angle: Math.atan2(y + dy - p.y - 5, tx - p.x - 3) };
    }, { dx, dy });
    if (mobile) {
      const a = await center(touchId('cast'));
      await touch('touchStart', a);
      await touch('touchMove', { ...a, x: a.x + 36 * Math.cos(pt.angle), y: a.y + 36 * Math.sin(pt.angle) });
      await step();
      await touch('touchEnd');
    } else {
      await page.mouse.move(pt.x, pt.y);
      await page.mouse.down();
      await step();
      await page.mouse.up();
    }
  }

  await launch();
  const initial = await check(1);
  assert.ok(initial.oil > 0 && initial.wood > 0);
  assert.match(steps[0].text, mobile ? /摇杆/ : /空格/);
  await tap('#skip-onboarding');
  await step();
  assert.equal((await read()).status, 'skipped');
  await launch();
  assert.equal((await read()).guide, null);
  if (mobile) await tap(touchId('pause'));
  else await page.keyboard.press('Escape');
  await step();
  await tap('#replay-onboarding');
  await step(4, 67);
  assert.equal((await read()).guide, 1);
  await move(1, 15, true);
  await step(13);
  const landing = await check(2);
  console.log('JUMP', JSON.stringify(landing));
  assert.equal(landing.casts, 0);
  assert.ok(landing.dx > 30 && landing.ground, JSON.stringify(landing));
  await shoot(61, 9);
  let peakFire = 0, burningOil = 0;
  for (let i = 0; i < 26; i++) {
    await step();
    const q = await read();
    peakFire = Math.max(peakFire, q.fire);
    burningOil = Math.max(burningOil, q.burningOil);
    if (q.guide === 3 && burningOil) break;
  }
  const ignition = await check(3);
  assert.equal(ignition.casts, 1);
  assert.ok(peakFire >= 2 && burningOil > 0, JSON.stringify(ignition));
  if (mobile) await tap(dock('reload'));
  else await page.keyboard.press('r');
  // Wait for the real tick-driven reload. One fake rAF can run fewer than four physics steps on
  // a slow software renderer; do not infer that the reload finished from nominal wall-clock time.
  const pressed = await read();
  let pending = pressed;
  for (let i = 0; i < 8 && pending.reload === 0 && pending.material !== 'oil'; i++) {
    await step(4);
    pending = await read();
  }
  assert.ok(pending.reload > 0 || pending.material === 'oil', JSON.stringify({ pressed, pending }));
  let changed = pending;
  for (let i = 0; i < 18 && changed.material !== 'oil'; i++) {
    await step(4);
    changed = await read();
  }
  assert.equal(changed.material, 'oil', JSON.stringify({ pending, changed }));
  assert.equal(changed.guide, 3);
  assert.equal(changed.cue, 'shoot');
  await shoot(61, 9);
  let peakOilAdded = 0;
  for (let i = 0; i < 14; i++) {
    await step();
    peakOilAdded = Math.max(peakOilAdded, (await read()).oil - changed.oil);
  }
  // A real second impact can hurt the player. The observer advances while the guide yields to
  // immediate danger; returning to the terminal must reveal step 4 without another action.
  const reloaded = await read();
  assert.equal(reloaded.casts, 2);
  assert.ok(peakOilAdded > 0, JSON.stringify({ changed, reloaded }));
  const suppressed = reloaded.guide === null;
  if (reloaded.warnings.length) assert.equal(suppressed, true, 'Danger text must take priority');
  if (suppressed) {
    const hurt = reloaded.hp < landing.hp && reloaded.cause &&
      reloaded.warnings.some(v => v.includes(reloaded.cause));
    const heat = (reloaded.contactingFire || reloaded.burning > 0) &&
      reloaded.warnings.includes('高温 · 离开火源');
    assert.ok((hurt || heat) && reloaded.terminalOnscreen, JSON.stringify(reloaded));
    assert.equal(reloaded.markerVisible, false);
    assert.equal(reloaded.cue, undefined);
  } else assert.equal(reloaded.guide, 4, JSON.stringify(reloaded));
  console.log('SECOND_CAST', JSON.stringify({ reloaded, suppressed }));
  if (reloaded.dx > 34) { await move(-1, 12); await step(6); }
  // Hurt feedback lasts 84 simulation ticks, not a timer to fake through. Let all actual physics
  // continue on the safe side of the threshold and give the same lesson a chance to reappear.
  let returned = await read();
  // Residual burning can hurt after retreat; use the last visible warning, not the first damage tick.
  // Slow software renderers may execute fewer than four physics steps per fastForward(68).
  const deadline = returned.tick + 320;
  for (let i = 0; i < 120 && returned.guide === null && returned.tick < deadline; i++) {
    assert.ok(returned.hp > 0, 'Player must survive the voluntary retreat');
    // If the cave itself emits a new hazard, the player should keep retreating within the real
    // starting runway rather than stand in a corrosive plume waiting for a warning to time out.
    if(returned.warnings.some(v=>v.includes('腐蚀')||v.includes('缺氧'))&&returned.dx>-8){
      await move(-1,4);await step(2);
    }else await step(4);
    returned = await read();
  }
  const safe = await check(4);
  assert.equal(safe.casts, reloaded.casts, 'No extra action may advance the guide after the second impact');
  assert.ok(safe.terminalOnscreen && safe.markerVisible && safe.hp > 0 &&
    safe.warnings.length === 0, JSON.stringify(safe));
  console.log('GUIDE_RETURN', JSON.stringify(safe));
  // The terminal's context is live, even if a spreading fire temporarily masks the guide again.
  // Approach the safe-side terminal boundary, not the burning cask or some forced context.
  const compactBench = mobile && await page.locator('#touch-controls').getAttribute('data-compact') === 'true';
  const usable = q => q.station === '装配终端' && (!compactBench || q.field === 'bench');
  const approach = [];
  for (let i = 0; i < 12 && !usable(returned); i++) {
    await move(returned.worldDx > -8 ? -1 : 1, 4, false, true);
    await step(2);
    returned = await read();
    approach.push({ dx: returned.dx, tick: returned.tick, hp: returned.hp,
      cue: returned.cue, field: returned.field, station: returned.station });
  }
  console.log('GUIDE_TERMINAL', JSON.stringify({ returned, approach }));
  assert.ok(usable(returned), JSON.stringify({ returned, approach }));
  assert.equal(returned.casts, reloaded.casts);
  if (returned.warnings.length) {
    assert.equal(returned.guide, null);
    assert.equal(returned.markerVisible, false);
  } else assert.equal(returned.cue, 'bench', JSON.stringify(returned));
  const prompt = await page.evaluate(() => {
    const { dungeon: d } = window.__MININOITA__;
    return { chest: d.chestNearby, gear: d.gear.nearby?.kind, overExit: d.overExit };
  });
  console.log('TRIAL', JSON.stringify({ reloaded, peakFire, burningOil, peakOilAdded, prompt }));
  await tap(compactBench ? touchId('interact') : dock('bench'));
  await step();
  assert.equal((await read()).cue, 'fit', await page.evaluate(() => JSON.stringify({
    modal: document.querySelector('dialog[open]')?.id,
    cue: document.body.dataset.guide, page: document.querySelector('#rigging-bench')?.dataset.page,
  })));
  const trial = '#rigging-bench [data-rig-action=test]';
  await tap(trial);
  await step();
  assert.equal((await read()).cue, 'fit', 'Trial before edit must not complete the lesson');
  await tap('#rigging-bench [data-part=empty]');
  await step();
  assert.equal((await read()).cue, 'test');
  const worldBefore = await page.evaluate(() => window.__MININOITA__.dungeon.sim.ticks);
  await tap(trial);
  await step(9, 60);
  const preview = await page.locator('#rig-preview').evaluate(el => ({ ...el.dataset }));
  const completed = await read();
  assert.equal(await page.evaluate(() => window.__MININOITA__.dungeon.sim.ticks), worldBefore);
  assert.equal(completed.status, 'done');
  assert.equal(completed.material, 'empty');
  assert.ok(+preview.ticks > 10 && +preview.casts > 0 && +preview.fire > 0);
  await tap('#rigging-bench [data-rig-action=close]');
  await step();
  assert.equal((await read()).guide, null);
  assert.deepEqual(issues, []);
  return { steps, skippedThenReplayed: true, landing, peakFire, burningOil, peakOilAdded,
    material: [initial.material, reloaded.material, completed.material], suppression: { suppressed, reloaded, safe },
    preview, issues };
}

const server = await preview({ build: { outDir: process.env.FLOW_DIST || 'dist' },
  preview: { host: '127.0.0.1', port: 0, open: false } });
let browser;
try {
  browser = await chromium.launch({ executablePath: tools.audioBrowser(chromium),
    args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const results = [];
  for (const [width, height] of [[1280, 720], [844, 390], [915, 412], [390, 844]]) {
    if (process.env.U5_VIEW && String(width) !== process.env.U5_VIEW) continue;
    const mobile = width < 1000, viewport = { width, height };
    const ctx = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile,
      deviceScaleFactor: mobile ? 2 : 1 });
    try {
      console.log('START', width, height);
      results.push({ viewport, ...await run(ctx, mobile, server.resolvedUrls.local[0]) });
      console.log(JSON.stringify(results.at(-1)));
    } finally { await ctx.close(); }
  }
  assert.ok(results.length, 'No matching U5_VIEW');
  if (!process.env.U5_VIEW)
    assert.ok(results.some(r => r.suppression.suppressed), 'Suite must exercise genuine danger suppression');
  if (process.argv[2]) await writeFile(process.argv[2],
    JSON.stringify({ chromium: browser.version(), renderer: 'SwiftShader', lighting: 'legacy', seed, results }, null, 2));
} finally {
  await browser?.close();
  await new Promise(done => server.httpServer.close(done));
}
