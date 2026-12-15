// Browser exercise for the standard Cinder Axiom run, not a copy of reward or spawn logic.
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import tools from './audio-browser.cjs';
import { waitForGame } from './browser-ready.mjs';

const server = await preview({
  build: { outDir: process.env.FLOW_DIST || 'dist' },
  preview: { host: '127.0.0.1', port: 0 },
});
let browser;
try {
  browser = await chromium.launch({
    executablePath: tools.audioBrowser(chromium),
    args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const issues = [];
  page.on('pageerror', error => issues.push(error.message));
  const start = new Date('2026-01-01T00:00:00Z');
  await page.clock.install({ time: start });
  await page.clock.pauseAt(new Date(+start + 1000));
  await page.goto(server.resolvedUrls.local[0] + '?skipBench=1');
  await waitForGame(page);
  const seed = process.env.FLOW_SEED || 'AUDIT-PLAIN';
  const biome = process.env.FLOW_BIOME || 'CORROSIVE';
  await page.evaluate(async ({ seed, biome }) => {
    const api = window.__GAME_API__;
    api.setLightingBackend('legacy');
    await api.startRoguelike(seed, { biomeId: biome, starterKit: 'oil' });
    api.setPaused(false);
  }, { seed, biome });
  const step = async (count = 1) => {
    for (let i = 0; i < count; i++) await page.clock.fastForward(17);
  };
  const snap = () => page.evaluate(() => {
    const { dungeon: d, wizard } = window.__MININOITA__;
    const { x, y, hp } = wizard.player;
    const { state, gold, kills, envKills, activeTicks, ascension } = d.run;
    return {
      x, y, hp, state, gold, kills, envKills, activeTicks, coins: d.enemies.coinCount,
      casts: wizard.wands.casts, shots: wizard.wands.shots, selected: wizard.wands.selected,
      slots: wizard.wands.slots.map(w => w.rig),
      parts: { ...d.run.parts?.counts },
      payload: wizard.wands.slots[wizard.wands.selected]?.rig?.PAYLOAD,
      reload: d.run.parts?.reload ?? null,
      charge: ascension?.charge, owned: ascension?.owned,
      orbs: ascension?.orbs.map(q => ({ x: q.x, y: q.y, value: q.value })) || [],
      enemies: d.enemies.audioTargets.map(e => ({
        x: e.x + e.width / 2, y: e.y + e.height / 2, hp: e.hp, encounter: e.encounter, kind: e.kind,
      })),
      groups: d.tower?.encounters ?? [],
      loot: d.gear.items.filter(q => q.beacon).map(q => ({ x: q.x, y: q.y, part: q.part })),
    };
  });
  const aim = p => page.evaluate(({ x, y }) => {
    const view = window.__GAME_API__.getState().viewport;
    const r = document.querySelector('#world').getBoundingClientRect();
    return { x: r.left + (x - view.x + .5) * r.width / view.width,
      y: r.top + (y - view.y + .5) * r.height / view.height };
  }, p);
  const setMove = async (current, next) => {
    if (current === next) return current;
    if (current) await page.keyboard.up(current);
    if (next) await page.keyboard.down(next);
    return next;
  };
  const fireAt = async (p, frames = 4) => {
    const c = await aim(p);
    await page.mouse.move(c.x, c.y);
    await page.mouse.down();
    await step(frames);
    await page.mouse.up();
  };
  await step(16);
  const opening = await snap();
  console.log('OPENING', JSON.stringify({ pose: [opening.x, opening.y], slots: opening.slots, groups: opening.groups }));
  assert.equal(opening.slots.length, 2);
  assert.deepEqual(opening.slots[1], {});
  assert.equal(opening.slots[0].CHASSIS, 'jet');
  assert.ok(opening.groups.length >= 3 && opening.groups.length <= 4, JSON.stringify(opening.groups));
  assert.ok(opening.groups.every((_, i) => {
    const n = opening.enemies.filter(e => e.encounter === i).length;
    return n >= 3 && n <= 5;
  }), JSON.stringify(opening.enemies));
  // Remaining checks use real keyboard and pointer events on the built product.
  const entranceOnly = process.env.FLOW_OPENING_ONLY === '1';
  const story = entranceOnly ? {} : await playOpening(page, { opening, snap, step, aim, setMove, fireAt });
  assert.deepEqual(issues, []);
  const mobile = entranceOnly ? null : await checkHandset(browser, server.resolvedUrls.local[0], seed, biome);
  const report = { seed, biome, platform: 'Chromium / SwiftShader (software)', opening, ...story, mobile, issues };
  if (process.argv[2]) await writeFile(process.argv[2], JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
} finally {
  await browser?.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}

async function playOpening(page, controls) {
  const { opening, snap, step, fireAt } = controls;
  const hud = await page.locator('#wandSlots button').evaluateAll(nodes => nodes.map(n => ({
    label: n.textContent.trim(), disabled: n.disabled,
  })));
  assert.equal(hud.length, 4);
  assert.match(hud[0].label, /喷流/);
  assert.match(hud[1].label, /空备用框架/);
  assert.ok(hud[1].disabled);
  assert.ok(hud.slice(2).every(n => n.disabled && n.label.includes('空')));
  const bar = page.locator('#essence-bar');
  assert.equal(await bar.isVisible(), true);
  const arrow = page.locator('#wayfinder');
  const arrowState = () => arrow.evaluate(el => ({
    kind: el.dataset.kind, x: Number(el.dataset.x), y: Number(el.dataset.y),
    onscreen: el.dataset.onscreen, opacity: getComputedStyle(el).opacity,
  }));
  const wayIn = await arrowState();
  assert.equal(wayIn.kind, 'camp');
  assert.equal(wayIn.onscreen, 'true');
  assert.equal(wayIn.opacity, '0');
  assert.ok(Number.isFinite(wayIn.x) && Number.isFinite(wayIn.y));

  const first = opening.enemies.filter(e => e.encounter === 0);
  const initialDistance = Math.min(...first.map(e => Math.hypot(e.x - opening.x, e.y - opening.y)));
  assert.ok(initialDistance >= 70 && initialDistance <= 152, 'Encounter must be close but outside the spawn');
  const fight = await playCamp(page, controls, 0);
  const firstClear = await snap();
  console.log('FIRST-CAMP', JSON.stringify({ fight, kills: firstClear.kills, loot: firstClear.loot }));
  assert.ok(fight.first !== null && fight.first <= 300, JSON.stringify({ fight, firstClear }));
  assert.ok(fight.coins > 0 && (fight.orbs > 0 || firstClear.charge > 0), JSON.stringify({ fight, firstClear }));
  assert.ok(!firstClear.enemies.some(e => e.encounter === 0), JSON.stringify(firstClear));
  assert.ok(firstClear.loot.length > 0, 'Clearing the first actual group must drop beacon loot.');

  const ascended = [];
  const choose = async () => {
    const dialog = page.locator('#ascension-choice');
    assert.equal(await dialog.isVisible(), true);
    const before = await snap();
    assert.equal(before.state, 'ascend');
    assert.ok(await dialog.locator('[data-power]').count() === 3);
    assert.ok(await dialog.locator('[data-power="double"]').count() === 1);
    await step(6);
    assert.equal((await snap()).activeTicks, before.activeTicks, 'Combat pauses during the choice');
    await page.keyboard.press('Digit1');
    await step(15); // Clear the QA.4 cast guard; no held press is recycled.
    const after = await snap();
    assert.equal(after.state, 'playing');
    assert.ok(after.owned.includes('double'));
    const row = { before: before.charge, after: after.charge, atTick: before.activeTicks };
    ascended.push(row);
    console.log('ASCEND', JSON.stringify(row));
  };
  if (firstClear.state === 'ascend') await choose();

  const beforePickup = await snap();
  assert.ok(beforePickup.loot.some(q => q.part === 'brine'), 'First camp beacon guarantees a brine cartridge.');
  await collectFirstBeacon(page, controls, choose);
  const equipped = await snap();
  console.log('PART-PICKUP', JSON.stringify({ slots: equipped.slots, parts: equipped.parts }));
  assert.equal(equipped.slots.length, 2);
  assert.equal(equipped.selected, 0);
  assert.equal(equipped.parts.brine, 1);
  for (let attempt = 0; attempt < 4 && (await snap()).payload !== 'brine'; attempt++) {
    if ((await snap()).state === 'ascend') await choose();
    await step(16);
    await page.keyboard.press('r');
    for (let i=0;i<6;i++) {
      await step(6);
      if ((await snap()).state === 'ascend') await choose();
    }
  }
  assert.equal((await snap()).payload, 'brine');
  await step(15);
  const beforeCast = await snap();
  await fireAt({ x: beforeCast.x + 40, y: beforeCast.y + 2 }, 3);
  const pickedCast = await snap();
  assert.ok(pickedCast.casts > beforeCast.casts, 'The equipped drop must actually cast');
  await step(15);
  if ((await snap()).state === 'ascend') await choose();
  const nextWay = await arrowState();
  assert.ok(wayIn.x !== nextWay.x || wayIn.y !== nextWay.y);
  assert.equal(nextWay.onscreen, 'false', 'The incident route must exercise the actual edge arrow');
  if (nextWay.onscreen === 'false') {
    assert.notEqual(nextWay.opacity, '0');
    const box = await arrow.boundingBox();
    const viewport = page.viewportSize();
    assert.ok(box && box.x >= 0 && box.y >= 0 && box.x + box.width <= viewport.width + 1);
    assert.ok(box.y + box.height <= viewport.height + 1);
  }

  console.log('WAYFINDER', JSON.stringify({ before: wayIn, after: nextWay }));
  if (!ascended.length) {
    await page.keyboard.press('Digit1');
    await playCamp(page, controls, 1, true);
    await choose();
  }
  const ready = await snap();
  assert.ok(ready.activeTicks <= 90 * 60, 'First run receives a real part and ascends by 90s');
  await page.keyboard.press('Digit1');
  await step(40);
  const beforeDouble = await snap();
  await fireAt({ x: beforeDouble.x + 40, y: beforeDouble.y + 2 }, 3);
  const double = await snap();
  assert.equal(double.casts - beforeDouble.casts, 1);
  assert.ok(double.shots - beforeDouble.shots >= 2, 'Ascension must emit actual additional shots');
  console.log('SHOT-COUNT', double.shots - beforeDouble.shots);
  return {
    hud, initialDistance, fight, reachedWayfinder: wayIn, nextWayfinder: nextWay,
    firstClear: { tick: firstClear.activeTicks, kills: firstClear.kills, envKills: firstClear.envKills, loot: firstClear.loot },
    equipped: equipped.slots, lootCastCount: pickedCast.casts - beforeCast.casts, lootShots: pickedCast.shots - beforeCast.shots,
    ascended, shotsPerCast: double.shots - beforeDouble.shots,
  };
}

async function playCamp(page, controls, encounter, stopAtChoice = false) {
  const { snap, step, aim, setMove, opening } = controls;
  const openingSeedShaft = s => opening.x === 120 && opening.y === 196 && s.x > 262 && s.x < 312;
  const seen = { coins: 0, orbs: 0, first: null };
  let held, down = false, jump = false, lastX = 0;
  try {
    for (let i = 0; i < 350; i++) {
      const s = await snap();
      if (i > 0 && i % 45 === 0) console.log('CAMP-ROUTE', JSON.stringify({
        encounter, tick: s.activeTicks, pose: [s.x, s.y], hp: s.hp, kills: s.kills, charge: s.charge,
      }));
      if (s.state !== 'playing' || (stopAtChoice && s.owned?.length)) break;
      const pool = s.enemies.filter(e => e.encounter === encounter && e.hp > 0);
      if (!pool.length) break;
      pool.sort((a, b) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y));
      const target = pool[0], dx = target.x - s.x, dy = target.y - s.y;
      if (seen.first === null && Math.abs(dx) < 66 && Math.abs(dy) < 42) seen.first = s.activeTicks;
      held = await setMove(held, Math.abs(dx) > 30 ? (dx > 0 ? 'd' : 'a') : undefined);
      // The fixed incident route has a 25px shaft after the first camp. Cross it instead
      // of pushing endlessly against the far side; these are only physical keyboard inputs.
      const shaft = encounter === 1 && openingSeedShaft(s);
      const needJump = held && (shaft || i % 36 < 12 && ((i > 10 && Math.abs(s.x-lastX) < .6) || dy < -16));
      if (Boolean(needJump) !== jump) {
        jump = Boolean(needJump);
        await page.keyboard[jump ? 'down' : 'up']('w');
      }
      lastX = s.x;
      const p = await aim(target);
      await page.mouse.move(p.x, p.y);
      const stage = await page.locator('#world').boundingBox();
      const within = p.x > stage.x && p.x < stage.x + stage.width && p.y > stage.y && p.y < stage.y + stage.height;
      if (within && !down) { await page.mouse.down(); down = true; }
      if (!within && down) { await page.mouse.up(); down = false; }
      await step(4);
      const after = await snap();
      seen.coins = Math.max(seen.coins, after.coins);
      seen.orbs = Math.max(seen.orbs, after.orbs.length);
    }
  } finally {
    await setMove(held, undefined);
    if (jump) await page.keyboard.up('w');
    if (down) await page.mouse.up();
  }
  return seen;
}

async function collectFirstBeacon(page, { snap, step, setMove }, choose) {
  let held;
  try {
    for (let i = 0; i < 105; i++) {
      const s = await snap();
      if (s.state === 'ascend') {
        held = await setMove(held, undefined);
        await page.keyboard.up('w');
        await choose();
        continue;
      }
      const loot = s.loot[0];
      if (!loot) break;
      const card = page.locator('#gearComparison[data-beacon]:not([hidden])');
      if (await card.isVisible() && /交互拾取/.test(await card.textContent())) {
        await setMove(held, undefined);
        held = undefined;
        await page.keyboard.press('e');
        await step(3);
        if ((await snap()).parts.brine > (s.parts.brine ?? 0)) return;
      }
      held = await setMove(held, loot.x > s.x + 3 ? 'd' : 'a');
      if (i % 28 === 20) await page.keyboard.down('w');
      if (i % 28 === 27) await page.keyboard.up('w');
      await step(3);
    }
  } finally {
    await setMove(held, undefined);
    await page.keyboard.up('w');
  }
  assert.fail('No keyboard pickup of a real beacon: ' + JSON.stringify(await snap()));
}


async function checkHandset(browser, url, seed, biome) {
  const context = await browser.newContext({
    viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true,
  });
  const page = await context.newPage();
  const issues = [];
  page.on('pageerror', e => issues.push(e.message));
  try {
    await page.goto(url + '?skipBench=1&touch=1&native=android');
    await waitForGame(page);
    await page.evaluate(async ({ seed, biome }) => {
      const api = window.__GAME_API__;
      api.setLightingBackend('legacy');
      await api.startRoguelike(seed, { biomeId: biome, starterKit: 'oil' });
      api.setPaused(false);
    }, { seed, biome });
    const belt = page.locator('#touch-controls [data-touch-id=wand2]');
    const main = page.locator('#touch-controls [data-touch-id=wand1]');
    await page.locator('#touch-controls[data-compact=true][data-mode=play]').waitFor({state:'visible'});
    assert.equal(await main.isVisible(), true);
    assert.equal(await belt.isVisible(), false, 'the empty frame has no compact touch control');
    await page.locator('#riggingDock [data-rig=reload]').tap();
    await page.waitForFunction(() => window.__MININOITA__.wizard.wands.slots[0].rig.PAYLOAD === 'oil');
    const state = await page.evaluate(() => {
      const { wizard } = window.__MININOITA__;
      const hp = document.querySelector('#wizardHUD').getBoundingClientRect();
      const bar = document.querySelector('#essence-bar').getBoundingClientRect();
      const belt = document.querySelector('#touch-controls [data-touch-id=wand2]').getBoundingClientRect();
      const inside = (r, t) => r.left < t.right && r.right > t.left && r.top < t.bottom && r.bottom > t.top;
      return { slots: wizard.wands.slots.length, selected: wizard.wands.selected,
        barSize: [bar.width, bar.height], hpInside: hp.left >= 0 && hp.top >= 0 && hp.right <= innerWidth,
        barOverTouch: inside(bar, belt) };
    });
    assert.equal(state.slots, 2);
    assert.equal(state.selected, 0);
    assert.ok(state.barSize.every(x => x > 0) && state.hpInside && !state.barOverTouch, JSON.stringify(state));

    // Call the production elite-drop generator and stage the player beside the relic.
    // The desktop route separately proves unassisted combat drops and keyboard pickup.
    const relic = await page.evaluate(() => {
      const { dungeon: d, wizard } = window.__MININOITA__, p = wizard.player;
      const n = d.gear.items.length;
      d.gear.drop(p.x + 9, p.y + 9, true);
      const q = d.gear.items.slice(n).find(q => q.kind === 'wand' && q.wand?.affix);
      if (!q) throw Error('no authored elite relic');
      p.x = q.x - 3;
      return { name: q.wand.name, affix: q.wand.affix };
    });
    const pickup = page.locator('#touch-controls [data-touch-id=interact][aria-label="拾取"]');
    await pickup.tap();
    await belt.waitFor({state:'visible'});
    assert.equal(await belt.textContent(), '3');
    const selected = () => page.evaluate(() => {
      const w = window.__MININOITA__.wizard.wands;
      return { index: w.selected, name: w.slots[w.selected].name, affix: w.slots[w.selected].affix };
    });
    assert.deepEqual(await selected(), { index: 2, ...relic });
    assert.ok(!await belt.isDisabled());
    await main.tap();
    assert.equal((await selected()).index, 0);
    await belt.tap();
    const selectedAgain = await selected();
    assert.deepEqual(selectedAgain, { index: 2, ...relic });
    assert.equal(await belt.evaluate(e => {
      const b = e.getBoundingClientRect(), r = document.querySelector('#essence-bar').getBoundingClientRect();
      return b.left < r.right && b.right > r.left && b.top < r.bottom && b.bottom > r.top;
    }), false);
    assert.deepEqual(issues, []);
    return { ...state, emptySecondaryHidden: true, relic: selectedAgain, viewport: [844, 390],
      method: 'Playwright touch emulation; not a handset' };
  } finally {
    await context.close();
  }
}
