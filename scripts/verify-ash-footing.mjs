// Real production dungeon, actual Chrome touch input and game ticks. Only the deposit is planted.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import tools from './audio-browser.cjs';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const source = await readFile(new URL('../src/physics/MaterialProperties.ts', import.meta.url), 'utf8');
const registry = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const M = await import('data:text/javascript;base64,' + Buffer.from(registry).toString('base64'));
const blockers = M.MATERIAL_PROPERTIES.map(m =>
  m.phase === 'SOLID' || m.phase === 'POWDER' && m.id !== M.ASH && m.id !== M.CHARCOAL);

const server = await preview({
  build: { outDir: process.env.FLOW_DIST || 'dist' },
  preview: { host: '127.0.0.1', port: 0 },
});
const browser = await chromium.launch({
  executablePath: tools.audioBrowser(chromium),
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const url = server.resolvedUrls.local[0] + '?skipBench=1&native=android&touch=1';

try {
  const profiles = [];
  for (const [width, height, dir] of [[844, 390, 1], [915, 412, -1]]) {
    const context = await browser.newContext({
      viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 2,
    });
    const page = await context.newPage(), errors = [];
    const cdp = await context.newCDPSession(page);
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.addInitScript(() => localStorage.setItem('cinder.onboarding.v1', 'done'));
    const t0 = new Date('2026-01-01T00:00:00Z');
    await page.clock.install({ time: t0 });
    await page.clock.pauseAt(new Date(+t0 + 1000));
    await page.goto(url);
    await page.waitForFunction(() => !!window.__GAME_API__);
    await page.evaluate(() => window.__GAME_API__.startRoguelike('AUDIT-PLAIN', { chooseKit: true }));
    await page.locator('#runKitPicker [data-starter-kit=oil]').tap();
    for (let i = 0; i < 15; i++) await page.clock.fastForward(18);
    const stick = page.locator('#touch-controls [data-touch-id=stick]');
    const rect = await stick.boundingBox();
    assert.ok(rect);
    const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
    const dy = Math.min(height - y - 2, 42);
    const move = { x: x + dir * dy * .82, y: y + dy, id: 1 };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [move] });
    await page.waitForFunction(() => window.__MININOITA__.wizard.input.dive, null, { polling: 25, timeout: 2000 });
    const row = await page.evaluate(({ dir, rock, ash, air, blockers }) => {
      const { dungeon: d, wizard, sim } = window.__MININOITA__, p = wizard.player, w = sim.world;
      const feet = Math.round(p.y + p.height), first = p.x;
      let planted = 0;
      for (let i = 0; i < 23; i++) {
        const col = Math.round(first) + (dir > 0 ? p.width : -1) + i * dir;
        if (w.mat[feet * w.width + col] === air) throw new Error('No runway at ' + col);
        if (i < 3 || i >= 16) continue;
        for (let j = 1; j <= 4; j++) {
          const idx = (feet - j) * w.width + col;
          if (w.mat[idx] !== air) continue;
          w.set(col, feet - j, (i + j) % 3 === 2 ? ash : rock);
          sim.dirty.paint(col, feet - j);
          planted++;
        }
      }
      let stalls = 0, inside = 0, active = 0;
      const base = sim.ticks;
      for (let t = 0; t < 26; t++) {
        window.__GAME_API__.stepTicks(1);
        if (p.vx * dir <= 0) stalls++;
        if (wizard.input.dive && wizard.input.touchAxis * dir > 0) active++;
        for (let r = Math.floor(p.y); r < p.y + p.height - 1e-6; r++)
          for (let c = Math.floor(p.x); c < p.x + p.width - 1e-6; c++) {
            const id = w.mat[r * w.width + c];
            if (blockers[id]) inside++;
          }
      }
      return { floor: d.run.floor, biome: d.run.biomeId, planted, delta: (p.x - first) * dir,
        ticks: sim.ticks - base, x: first, y: feet, stalls, inside, active, axis: wizard.input.touchAxis };
    }, { dir, rock: M.ROCK, ash: M.ASH, air: M.AIR, blockers });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [move] });
    console.log('ASH_FOOTING', JSON.stringify({ width, height, dir, ...row, errors }));
    profiles.push({ row, errors });
    await context.close();
  }
  for (const { row, errors } of profiles) {
    assert.deepEqual(errors, []);
    assert.ok(row.floor === 1 && row.planted === 52 && row.active === 26 && row.ticks === 26);
    assert.ok(row.delta > 22 && !row.stalls && !row.inside);
  }
} finally {
  await browser.close();
  await server.close();
}
