import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import tools from './audio-browser.cjs';

const server = await preview({ build: { outDir: process.env.FLOW_DIST || 'dist' },
  preview: { host: '127.0.0.1', port: 0, open: false } });
let browser;
try {
  browser = await chromium.launch({ executablePath: tools.audioBrowser(chromium),
    args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const results = [];
  for (const nearBreach of [true, false]) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    try {
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      const start = new Date('2026-01-01T00:00:00Z');
      await page.clock.install({ time: start });
      await page.clock.pauseAt(new Date(+start + 500));
      await page.addInitScript(() => localStorage.setItem('cinder.onboarding.v1', 'done'));
      await page.goto(server.resolvedUrls.local[0] + '?skipBench=1');
      await page.waitForFunction(() => !!window.__GAME_API__);
      await page.evaluate(() => window.__GAME_API__.startRoguelike('AUDIT-PLAIN', { chooseKit: true }));
      await page.locator('#runKitPicker [data-starter-kit=oil]').click();
      const initial = await page.evaluate(nearBreach => {
        // Isolate the collision in a bounded physical fixture on the real generated Depth 1 map.
        // No actor damage, reward, timing, or kill attribution APIs are stubbed or called by the harness.
        const { dungeon: d } = window.__MININOITA__, sim = d.sim, w = sim.world;
        const rigid = sim.explosions.rigid;
        const enemy = d.enemies.targets.find(e => e.hp > 0 && e.hp < 45 && e.kind !== 'POWDER_BEETLE');
        if (!d.tower?.grammar || !rigid || !enemy) throw Error('Production level or actor missing');
        const x = Math.floor(d.wizard.player.x) + 43, y = Math.floor(d.wizard.player.y);
        enemy.x = x; enemy.y = y; enemy.vx = enemy.vy = 0;
        for (let j = y - 28; j <= y + 15; j++)
          for (let i = x - 9; i < x + 18; i++) w.set(i, j, 0, true);
        for (let i = x - 9; i < x + 18; i++) w.set(i, y + 10, 1, true);
        w.set(x + 4, y - 20, 4, true);
        sim.registerWeakPoint(x + 4, y - 20, 1, 1);
        if (nearBreach) sim.markBreachSource(x + 4, y - 20, 1);
        w.set(x + 4, y - 20, 0, true);
        const cells = [];
        for (let j = y - 11; j < y - 7; j++) for (let i = x; i < x + 7; i++) {
          w.set(i, j, 1, true); cells.push(i + j * w.width);
        }
        const body = rigid.extract(cells, 0, 7.5, 0, cells.length, 'collapse');
        if (body < 0) throw Error('The production rigid pool rejected this physical fixture');
        window.__chainAuditEnemy = enemy;
        return { body, hp: enemy.hp, tick: sim.ticks, depth: d.run.floor, preset: d.tower.biomeId };
      }, nearBreach);
      let out;
      for (let tries = 0; tries < 24; tries++) {
        await page.clock.fastForward(40);
        out = await page.evaluate(() => {
          const { dungeon: d } = window.__MININOITA__, e = window.__chainAuditEnemy;
          return { cause: e.fatalSource, hp: e.hp, tick: d.sim.ticks, kills: d.run.kills, env: d.run.envKills,
            breach: d.runKillKinds.breach, chain: d.runKillKinds.chain, count: d.enemies.coinCount };
        });
        if (out.kills) break;
      }
      assert.deepEqual(errors, []);
      assert.equal(initial.depth, 1);
      assert.equal(out.cause, '环境坍塌', JSON.stringify({ initial, out }));
      assert.deepEqual([out.hp, out.kills, out.env, out.breach, out.chain], [0, 1, 1, +nearBreach, +!nearBreach]);
      results.push({ nearBreach, initial, out, errors });
    } finally { await page.close(); }
  }
  assert.equal(results[0].out.count * 2, results[1].out.count * 3);
  for (const row of results) console.log(JSON.stringify(row));
  if (process.argv[2]) await writeFile(process.argv[2], JSON.stringify(results, null, 2) + '\n');
} finally {
  await browser?.close();
  await new Promise(done => server.httpServer.close(done));
}
