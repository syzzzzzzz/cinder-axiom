// Real keyboard and in-world DOM validation of the incident seed's first safe reward.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { createServer, preview } from 'vite';
import tools from './audio-browser.cjs';

const server = process.env.FIRST_HOUR_DIST
  ? await preview({ build: { outDir: process.env.FIRST_HOUR_DIST }, preview: { host: '127.0.0.1', port: 0 } })
  : await createServer({ logLevel: 'error', server: { host: '127.0.0.1', port: 0, hmr: false } });
if (!process.env.FIRST_HOUR_DIST) await server.listen();
const browser = await chromium.launch({
  executablePath: tools.audioBrowser(chromium),
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  const initial = new Date('2026-01-01T00:00:00Z');
  await page.clock.install({ time: initial });
  await page.clock.pauseAt(new Date(+initial + 1000));
  await page.addInitScript(() => {
    // Only count labels that were actually laid out, not queued, hidden or out of view.
    window.pacingText = () => [...document.querySelectorAll('.world-lettering span:not([hidden])')]
      .filter(n => n.getClientRects().length && getComputedStyle(n).visibility === 'visible')
      .map(n => n.textContent);
  });
  await page.goto(server.resolvedUrls.local[0] + '?skipBench=1');
  await page.waitForFunction(() => !!window.__GAME_API__);
  const opening = await page.evaluate(async () => {
    const api = window.__GAME_API__;
    await api.startRoguelike('AUDIT-PLAIN', { biomeId: 'CORROSIVE', starterKit: 'oil' });
    api.setPaused(false);
    const d = window.__MININOITA__.dungeon, p = d.wizard.player;
    const cacheIndex = d.tower.chests.findIndex(q => Math.hypot(q.x-p.x-3,q.y-p.y-6)<44);
    const start = d.tower.chests[cacheIndex];
    if (!start) throw Error('Missing starter apron cache');
    const threats = d.enemies.audioTargets.filter(e => e.encounter === 0)
      .map(e => ({kind:e.kind,elite:!!e.elite,onWatch:!!e.onWatch}));
    return { spawn: [p.x, p.y], maxHp:p.maxHp, cache: [start.x, start.y], cacheIndex, threats, ambient: d.ambient };
  });
  assert.deepEqual(opening.threats.map(e=>e.kind), ['OIL_SLIME', 'GAS_STALKER', 'ACID_CARRIER']);
  assert.ok(opening.threats.every(e=>!e.elite&&e.onWatch));
  assert.ok(opening.ambient >= .31);
  const key = opening.cache[0] < opening.spawn[0] ? 'a' : 'd';
  await page.keyboard.down(key);
  let reachable = false;
  for (let i = 0; i < 80; i++) {
    await page.clock.fastForward(17);
    reachable = await page.evaluate(index => window.__MININOITA__.dungeon.chestNearby === index,
      opening.cacheIndex);
    if (reachable) break;
  }
  await page.keyboard.up(key);
  assert.equal(reachable, true, 'Cache must be reachable by keyboard from actual spawn');
  await page.keyboard.press('e');
  await page.clock.fastForward(34);
  const loot = await page.evaluate(index => {
    const d = window.__MININOITA__.dungeon;
    return { gold:d.run.gold, hp:d.wizard.player.hp, maxHp:d.wizard.player.maxHp, drawn:window.pacingText(),
      opened:d.chestOpened(index) };
  }, opening.cacheIndex);
  assert.equal(loot.opened, true);
  assert.equal(loot.gold, 10);
  assert.equal(loot.maxHp, opening.maxHp + 6);
  assert.equal(loot.hp, loot.maxHp);
  assert.ok(loot.drawn.includes('+10 金币'), JSON.stringify(loot));
  await page.evaluate(() => {
    // Known non-damaging health baseline above; introduce controlled oxygen-starved air, not fake HUD text.
    const s = window.__MININOITA__.sim;
    s.atmosphere.oxygen.fill(.19);
  });
  let damage;
  for (let i = 0; i < 56; i++) {
    await page.clock.fastForward(17);
    damage = await page.evaluate(() => {
      const d = window.__MININOITA__.dungeon, p = d.wizard.player;
      return { hp: p.hp, source: p.lastDamageSource, drawn: window.pacingText() };
    });
    if (damage.drawn.some(text => text.includes('缺氧 −'))) break;
  }
  assert.equal(damage.source, '酸雾缺氧');
  assert.ok(damage.hp < loot.hp && damage.drawn.some(text => text.includes('酸雾缺氧 −')), JSON.stringify(damage));
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ seed: 'AUDIT-PLAIN', viewport: [1280, 720], opening, loot, oxygenPositive: damage,
    errors, renderer: 'Chromium SwiftShader' }, null, 2));
} finally {
  await browser.close();
  if (process.env.FIRST_HOUR_DIST) await new Promise(resolve => server.httpServer.close(resolve));
  else await server.close();
}
