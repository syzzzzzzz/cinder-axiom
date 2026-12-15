import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import tools from './audio-browser.cjs';
import ts from 'typescript';

// Independent half-open overlap oracle, using the registered game material IDs.
const registrySource = await readFile(new URL('../src/physics/MaterialProperties.ts', import.meta.url), 'utf8');
const registry = ts.transpileModule(registrySource, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { AIR, STONE, WOOD, MATERIAL_PROPERTIES } = await import(
  'data:text/javascript;base64,' + Buffer.from(registry).toString('base64'));

const output = process.argv[2] || 'artifacts/first-hour-e2e.json';
const baseline = process.env.FIRST_HOUR_BASELINE === '1';
const materials = { AIR, STONE, WOOD, solid: MATERIAL_PROPERTIES.map(m => m.id !== AIR && m.phase === 'SOLID') };
const auditPoses = [
  { name: 'A', x: 332.7387163930588, y: 254 },
  { name: 'B', x: 323.6483148944262, y: 258.16 },
];
const scopes = [
  ['AUDIT-PLAIN', 'CORROSIVE', false],
  ['TOUR-9B', 'FLOODED', false],
  ['FIRST-HOUR-ACID-2', 'CORROSIVE', true],
  ['FIRST-HOUR-MINES', 'MINES', true],
  ['FIRST-HOUR-FOUNDRY', 'FOUNDRY', true],
  ['FIRST-HOUR-ICE', 'FROZEN_VAULT', true],
  ['FIRST-HOUR-CRYSTAL', 'CRYSTAL_HALL', true],
];
const server = await preview({
  build: { outDir: process.env.FIRST_HOUR_DIST || 'dist' },
  preview: { host: '127.0.0.1', port: 0 },
});
const browser = await chromium.launch({
  executablePath: tools.audioBrowser(chromium),
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});

function setupProbe(m) {
  const eps = 1e-6;
  const pose = () => window.__MININOITA__.dungeon.wizard.player;
  const dungeon = () => window.__MININOITA__.dungeon;
  const passableBoards = new Set(), originalSteps = new WeakMap();
  const world = () => window.__MININOITA__.sim.world;
  const solid = (x, y, ignoreOneWay = false) => {
    const w = world();
    if (x < 0 || y < 0 || x >= w.width || y >= w.height) return true;
    const k = y * w.width + x, mat = w.mat[k];
    return m.solid[mat] && !(ignoreOneWay && mat === m.WOOD && passableBoards.has(k));
  };
  const count = (x, y, h = 12, w = 6, ignoreOneWay = true) => {
    let cells = 0;
    for (let j = Math.floor(y); j <= Math.floor(y + h - eps); j++)
      for (let i = Math.floor(x); i <= Math.floor(x + w - eps); i++) cells += Number(solid(i, j, ignoreOneWay));
    return cells;
  };
  const support = (x, feet) => {
    for (let dx = 0; dx < 6; dx++) if (!solid(x + dx, feet)) return false;
    return true;
  };
  const candidates = (e) => {
    const list = [];
    const cx = e.x + e.width / 2;
    for (let y = e.y + e.height - 1; y >= e.y - 11; y--) {
      for (let x = Math.floor(cx) - 18; x <= Math.floor(cx) + 18; x++) {
        if (x + 6 <= e.x || x >= e.x + e.width || y + 12 <= e.y || y >= e.y + e.height) continue;
        if (!count(x, y) && support(x, y + 12)) list.push({ x, y });
      }
    }
    list.sort((a, b) => Math.abs(a.x + 3 - cx) - Math.abs(b.x + 3 - cx));
    return list;
  };
  const ticks = [];
  let motionTag = 'boot';
  const record = () => {
    const { x, y, hp, grounded, jetting, rolling, stunTicks } = pose();
    const d = dungeon(), w = d.wizard;
    return {
      t: d.sim.ticks, x, y, hp, grounded, jetting, rolling, stunTicks,
      input: [w.input.left, w.input.right, w.input.thrust], casts: w.wands.casts, cells: count(x, y), motionTag,
    };
  };
  function attach() {
    ticks.length = 0;
    passableBoards.clear();
    const d = dungeon(), w = world();
    for (const r of d.tower?.oneWayPlatforms ?? [])
      for (let y = r.y; y < r.y + r.height; y++)
        for (let x = r.x; x < r.x + r.width; x++) passableBoards.add(y * w.width + x);
    motionTag = 'boot';
    const step = originalSteps.get(d) ?? d.step;
    originalSteps.set(d, step);
    d.step = function () {
      step.call(this);
      ticks.push(record());
    };
    ticks.push(record());
    const s = d.layout.spawn, e = d.layout.exit;
    let ahead = 0;
    for (let dx = 1; dx <= 80 && !count(s.x + dx, s.y); dx++) ahead = dx;
    return {
      spawn: s, exit: e, spawnWidth: ahead, spawnOverlap: count(s.x, s.y),
      spawnSupport: support(Math.floor(s.x), Math.floor(s.y + 12)),
      exitApron: [-8, 0, 8].map(dx => {
        const x = Math.floor(e.x + e.width / 2) - 3 + dx, feet = e.y + e.height;
        return { x, feet, clear: count(x, feet - 12) === 0, supported: support(x, feet) };
      }),
      exitStands: candidates(e),
      biome: d.run.biomeId, seed: d.run.seed,
    };
  }
  function burden({ x, y, seal }) {
    const p = pose(), sim = dungeon().sim;
    p.x = x; p.y = y; p.vx = p.vy = 0;
    // Recreate the reported 9 occupied pixels even if the repaired generator moves this rock ledge.
    // In the pressure case, force a solid raster wider than any local player safety search.
    const left = Math.floor(x), top = Math.floor(y);
    if (seal) {
      for (let iy = top - 52; iy <= top + 65; iy++)
        for (let ix = left - 52; ix <= left + 57; ix++) sim.world.set(ix, iy, m.STONE);
    } else if (count(x, y) < 9) {
      for (let iy = top + 2; iy < top + 5; iy++)
        for (let ix = left + 1; ix < left + 4; ix++) sim.world.set(ix, iy, m.STONE);
    }
    return record();
  }
  window.firstHour = {
    attach, record, burden, ticks, count, candidates,
    mark: v => { motionTag = v; },
  };
}

async function frame(page, ticks) {
  for (let i = 0; i < ticks; i++) await page.clock.fastForward(17);
}
async function fastTicks(page, ticks) {
  // For the 180-step soft-lock probe reuse the exact hosted game tick; real DOM input remains held.
  await page.evaluate(n => window.__GAME_API__.stepTicks(n), ticks);
  await frame(page, 2);
}
async function start(page, seed, biome, override) {
  return page.evaluate(async ({ seed, biome, override }) => {
    const api = window.__GAME_API__;
    // Exercise actual game WebGL2, but don't make software renderer timing a gameplay acceptance criterion.
    api.setLightingBackend('legacy');
    await api.startRoguelike(seed, { starterKit: 'oil', chooseKit: false, ...(override ? { biomeId: biome } : {}) });
    return window.firstHour.attach();
  }, { seed, biome, override });
}
function distance(rows) {
  const head = rows[0];
  return Math.max(0, ...rows.map(v => Math.hypot(v.x - head.x, v.y - head.y)));
}
function assertUnembedded(rows, tag) {
  const trapped = rows.filter(r => r.cells && r.hp > 0);
  assert.equal(trapped.length, 0, tag + ' solid overlap after live step: ' + JSON.stringify(trapped[0]));
}
async function uiState(page) {
  return page.evaluate(() => {
    const visible = selector => [...document.querySelectorAll(selector)].some(e =>
      e.getClientRects().length > 0 && getComputedStyle(e).visibility === 'visible' &&
      getComputedStyle(e).display !== 'none' && getComputedStyle(e).opacity !== '0');
    const map = document.getElementById('tacticalMap');
    const rgba = map.getContext('2d').getImageData(0, 0, map.width, map.height).data;
    let bright = 0, chroma = 0, maxLuma = 0;
    for (let i = 0; i < rgba.length; i += 4) {
      if (!rgba[i + 3]) continue;
      const hi = Math.max(rgba[i], rgba[i + 1], rgba[i + 2]);
      const lo = Math.min(rgba[i], rgba[i + 1], rgba[i + 2]);
      const light = (rgba[i] * .21 + rgba[i + 1] * .72 + rgba[i + 2] * .07);
      if (light >= 55) bright++;
      if (hi >= 150 && hi - lo >= 23) chroma++;
      maxLuma = Math.max(maxLuma, light);
    }
    const body = document.body.innerText;
    const debugSelectors = '#playheadFps,.camera-clock,#events,#depthGradientHUD,#profilerHUD';
    const debug = debugSelectors.split(',').filter(visible);
    return {
      title: document.title, hasOldName: /mininoita|重开训练/i.test(body), death: visible('#hubDeath'),
      touch: visible('#touch-controls [data-touch-id]'), debug, map: visible('#tacticalMap'),
      bright, chroma, maxLuma,
    };
  });
}
function requireClean(ui, death) {
  assert.equal(ui.death, death);
  assert.match(ui.title, /熔序\s*\/\s*Cinder Axiom/);
  assert.equal(ui.hasOldName, false);
  assert.equal(ui.touch, false, 'desktop touch chrome must be off');
  assert.deepEqual(ui.debug, [], 'visible debug controls: ' + ui.debug.join(', '));
  if (!death) {
    assert.equal(ui.map, true);
    assert.ok(ui.bright >= 20 && ui.chroma >= 2 && ui.maxLuma >= 170, JSON.stringify(ui));
  }
}

const rows = [], errors = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1365, height: 768 } });
  const page = await ctx.newPage();
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  const initial = new Date('2026-02-02T00:00:00Z');
  await page.clock.install({ time: initial });
  await page.clock.pauseAt(new Date(+initial + 1000));
  await page.goto(server.resolvedUrls.local[0] + '?skipBench=1');
  await page.waitForFunction(() => !!window.__GAME_API__);
  await page.evaluate(setupProbe, materials);
  for (const [seed, biome, override] of baseline ? scopes.slice(0, 2) : scopes) {
    const site = await start(page, seed, biome, override);
    assert.equal(site.biome, biome, seed + ' ecology');
    assert.equal(site.seed, seed);
    const given = await page.evaluate(poses => poses.map(p => ({
      ...p, stones: window.firstHour.count(p.x, p.y),
    })), seed === 'AUDIT-PLAIN' ? auditPoses : []);
    console.log('MAP', JSON.stringify({
      seed, biome, spawn: site.spawn, exit: site.exit, forwardPx: site.spawnWidth,
      spawnOverlap: site.spawnOverlap, exitStandPositions: site.exitStands.length,
      exitApron: site.exitApron, originalPoses: given,
    }));
    if (!baseline) {
      assert.ok(site.spawnWidth >= 28 && site.spawnOverlap === 0 && site.spawnSupport, JSON.stringify(site));
      assert.ok(site.exitStands.length >= 2 && site.exitApron.every(p => p.clear && p.supported),
        seed + ' lacks standing exit or adjacent landing: ' + JSON.stringify(site.exitApron));
    }
    await frame(page, 3);
    const ui = await uiState(page);
    console.log('PLAY_UI', JSON.stringify({ seed, ...ui }));
    if (!baseline) requireClean(ui, false);
    await page.evaluate(() => window.firstHour.mark('opening'));
    await page.keyboard.down('d');
    await frame(page, seed === 'AUDIT-PLAIN' ? 120 : 16);
    await page.keyboard.down('w');
    const box = await page.locator('#world').boundingBox();
    assert.ok(box);
    await page.mouse.move(box.x + box.width * .84, box.y + box.height * .47);
    await page.mouse.down();
    await frame(page, 42);
    await page.mouse.up();
    await page.keyboard.up('w');
    await frame(page, 22);
    await page.keyboard.up('d');
    const opening = await page.evaluate(() => window.firstHour.ticks.slice());
    console.log('ROUTE', JSON.stringify({
      seed, ticks: opening.length, peakSolid: Math.max(...opening.map(r => r.cells)),
      casts: opening.at(-1).casts, travel: distance(opening), last: opening.at(-1),
    }));
    if (!baseline) {
      assertUnembedded(opening, seed + ' opening');
      assert.ok(distance(opening) >= 12 && opening.some(p => p.jetting) && opening.at(-1).casts > 0);
      if (seed === 'TOUR-9B') {
        await page.evaluate(() => {
          const p = window.__MININOITA__.wizard.player;
          p.hp = 1; p.immunity = 0;
          if (!p.hurt(1000, '酸雾腐蚀')) throw Error('Failed to trigger real death path');
        });
        await frame(page, 95);
        const death = await uiState(page);
        requireClean(death, true);
        console.log('DEATH_UI', JSON.stringify({ seed, ...death }));
      }
    }
    rows.push({ seed, biome, site, ui, given, opening });
  }
  if (baseline) {
    await start(page, 'AUDIT-PLAIN', 'CORROSIVE', false);
    const buried = await page.evaluate(at => window.firstHour.burden(at), auditPoses[1]);
    await page.evaluate(() => window.firstHour.mark('baseline-B'));
    await page.keyboard.down('d');
    await page.keyboard.down('w');
    await fastTicks(page, 180);
    await page.keyboard.up('w');
    await page.keyboard.up('d');
    const track = await page.evaluate(() => window.firstHour.ticks.filter(p => p.motionTag === 'baseline-B'));
    console.log('BASELINE_B_CONTROL_180', JSON.stringify({
      startingOverlap: buried.cells, ticks: track.length,
      movement: distance([buried, ...track]), last: track.at(-1),
    }));
  } else {
    for (const test of [...auditPoses, { name: 'sealed', x: 323.6483148944262, y: 258.16, seal: true }]) {
      const site = await start(page, 'AUDIT-PLAIN', 'CORROSIVE', false);
      assert.equal(site.biome, 'CORROSIVE');
      await page.evaluate(name => window.firstHour.mark(name), test.name);
      const buried = await page.evaluate(p => window.firstHour.burden(p), test);
      assert.ok(buried.cells >= 9);
      await page.keyboard.down('d');
      await frame(page, 1);
      const first = await page.evaluate(() => window.firstHour.ticks.at(-1));
      assert.ok(first.t > buried.t && first.cells === 0, JSON.stringify({ buried, first }));
      if (test.seal) assert.ok(Math.hypot(first.x - buried.x, first.y - buried.y) > 40,
        'wide collapse should eject to known safe space, not imprison in a small air pocket');
      await page.keyboard.down('w');
      await frame(page, 14);
      await page.keyboard.up('w');
      await page.keyboard.up('d');
      const escaped = await page.evaluate(() => window.firstHour.record());
      assert.ok(Math.hypot(escaped.x - buried.x, escaped.y - buried.y) > 1);
      console.log('RECOVER', JSON.stringify({ name: test.name, buried, first, escaped }));
    }
    // A continuous 3-second commanded interval, starting at the second historical failure coordinate.
    await start(page, 'AUDIT-PLAIN', 'CORROSIVE', false);
    const before = await page.evaluate(at => window.firstHour.burden(at), auditPoses[1]);
    await page.evaluate(() => window.firstHour.mark('three-second-control'));
    await page.keyboard.down('a');
    await fastTicks(page, 60);
    await page.keyboard.down('w');
    await fastTicks(page, 60);
    await page.keyboard.up('a');
    await page.keyboard.down('d');
    await fastTicks(page, 60);
    await page.keyboard.up('d');
    await page.keyboard.up('w');
    const control = await page.evaluate(() => window.firstHour.ticks.filter(p => p.motionTag === 'three-second-control'));
    assertUnembedded(control, 'three-second control');
    assert.ok(control.length >= 180 && distance([before, ...control]) > 1, 'commanded 180-step stall');
    console.log('CONTROL_180', JSON.stringify({ steps: control.length, travel: distance([before, ...control]) }));
    const site = await start(page, 'AUDIT-PLAIN', 'CORROSIVE', false);
    await page.evaluate(() => window.firstHour.mark('blast-roll-fall'));
    await page.keyboard.down('d');
    await page.keyboard.down('w');
    await frame(page, 13);
    await page.keyboard.up('w');
    const blast = await page.evaluate(() => {
      const p = window.__MININOITA__.wizard.player, sim = window.__MININOITA__.sim;
      const serial = sim.explosions.serial;
      sim.explosions.triggerExplosion(p.x - 8, p.y + 4, 15, 1.2);
      return { newBlast: sim.explosions.serial !== serial, vx: p.vx, vy: p.vy, hp: p.hp };
    });
    await frame(page, 16);
    await page.keyboard.press('Shift');
    await frame(page, 14);
    await page.keyboard.up('d');
    await page.keyboard.down('a');
    await frame(page, 22);
    await page.keyboard.up('a');
    const game = await page.evaluate(() => window.firstHour.ticks.slice());
    assertUnembedded(game, 'blast-roll-fall');
    const rollFrames = game.filter(v => v.rolling).length;
    const fallPx = game.reduce((sum, row, i) => {
      if (!i || row.grounded || row.jetting) return sum;
      return sum + Math.max(0, row.y - game[i - 1].y);
    }, 0);
    assert.ok(blast.newBlast && rollFrames > 0 && fallPx > 1,
      JSON.stringify({ blast, rollFrames, fallPx, last: game.at(-1) }));
    console.log('BLAST_ROLL_FALL', JSON.stringify({
      blast, ticks: game.length, peakSolid: 0, travel: distance(game), rollFrames, fallPx,
    }));
    // Start on the actual generated threshold, check overlap and the real E interaction.
    await page.evaluate(at => {
      const p = window.__MININOITA__.wizard.player;
      p.x = at.x; p.y = at.y; p.vx = p.vy = 0;
    }, site.exitStands[0]);
    await frame(page, 2);
    const exit = await page.evaluate(() => window.__MININOITA__.dungeon.overExit);
    assert.equal(exit, true);
    await page.keyboard.press('e');
    const entered = await page.evaluate(() => window.__GAME_API__.getState().state);
    assert.equal(entered, 'rest');
    console.log('PORTAL_KEY', JSON.stringify({ seed: 'AUDIT-PLAIN', pose: site.exitStands[0], entered }));
  }
  assert.deepEqual(errors, []);
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, JSON.stringify({ baseline, browser: browser.version(), rows, errors }, null, 2) + '\n');
  console.log('PASS', JSON.stringify({ baseline, seedRuns: rows.length, browser: browser.version(), errors }));
} catch (error) {
  console.error('FIRST_HOUR_FAILED', error);
  throw error;
} finally {
  await browser.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
