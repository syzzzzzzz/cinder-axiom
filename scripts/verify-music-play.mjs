// Exercises the production game loop and clock. No music-intensity preview override.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const out = process.argv[2] ?? 'artifacts/audio-gameplay-smoke.json';
const server = await createServer({ root: process.env.MUSIC_GAME_ROOT, logLevel: 'error', server: { host: '127.0.0.1', port: 0, hmr: false } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--disable-webgl', '--no-sandbox'],
  });
  const page = await browser.newPage({ viewport: { width: 1200, height: 820 } });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto('http://127.0.0.1:' + server.httpServer.address().port + '/?skipBench=1');
  await page.waitForFunction(() => Boolean(window.__GAME_API__));
  await page.locator('[data-page="sandbox"]').click();
  await page.waitForFunction(() => window.__DEBUG_METRICS__.audio.state === 'running');
  await page.evaluate(async () => {
    const a = window.__GAME_API__;
    await a.startRoguelike('audio-empty-cast', { large: true, chooseKit: false, biomeId: 'MINES' });
    // Remove all actors in this otherwise ordinary Mine starting room to isolate a wand cast.
    window.__MININOITA__.dungeon.enemies.audioTargets.length = 0;
  });
  await page.waitForFunction(() => {
    const m = window.__DEBUG_METRICS__;
    return m.mode === 'ROGUELIKE' && m.audio.track.trackId === 'mines' && m.activeEnemies === 0;
  });
  const shots = await page.evaluate(async () => {
    const a = window.__GAME_API__, world = window.__MININOITA__;
    const tracks = [];
    const p = world.wizard.player, wands = world.wizard.wands;
    const before = wands.casts;
    const accepted = a.castSpellAtWorld(p.x + 38, p.y - 2);
    const end = performance.now() + 2400;
    while (performance.now() < end) {
      await new Promise(ok => setTimeout(ok, 80));
      const m = window.__DEBUG_METRICS__;
      tracks.push({ intensity: m.audio.track.intensity, layer: m.audio.track.layer, enemies: m.activeEnemies });
    }
    return { accepted, casts: wands.casts - before, tracks };
  });
  assert.equal(shots.accepted, true);
  assert.equal(shots.casts, 1);
  const peak = Math.max(...shots.tracks.map(row => row.intensity));
  const peakLayer = Math.max(...shots.tracks.map(row => row.layer));
  const mostEnemies = Math.max(...shots.tracks.map(row => row.enemies));
  assert.equal(mostEnemies, 0, 'the test must isolate the cast');
  assert.ok(peakLayer < 3 && peak < .85, JSON.stringify({ peak, peakLayer }));
  await page.evaluate(() => window.__GAME_API__.setPaused(true));
  await page.waitForFunction(() => window.__DEBUG_METRICS__.audio.track.cutoff === 650);
  await page.evaluate(() => {
    const a = window.__GAME_API__;
    a.setPaused(false);
    a.jumpToDepth(5, 'FROZEN_VAULT', ['PERPETUAL_DARKNESS']);
  });
  await page.waitForFunction(() => {
    const m = window.__DEBUG_METRICS__;
    return m.activeMutators.includes('PERPETUAL_DARKNESS') && m.audio.track.cutoff === 1050;
  });
  const result = { browser: browser.version(), emptyRoomCasts: shots.casts, peakIntensity: peak,
    peakLayer, sampledFrames: shots.tracks.length,
    pauseCutoffHz: 650, endlessDarknessCutoffHz: 1050, errors };
  assert.deepEqual(errors, []);
  await mkdir(dirname(out), { recursive: true });
  await writeFile(out, JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify(result));
} finally {
  await browser?.close();
  await server.close();
}
