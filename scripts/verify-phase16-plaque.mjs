// Production build. One coordinate reservation on existing rock, then exclusively trusted keyboard input.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import tools from './audio-browser.cjs';

const output = process.argv[2] || 'artifacts/phase16-plaque.json';
const seed = 'GRAMMAR-BLIND-14';
const server = await preview({
  build: { outDir: process.env.PLAQUE_DIST || 'dist' },
  preview: { host: '127.0.0.1', port: 0, open: false },
});
let browser;
try {
  browser = await chromium.launch({ executablePath: tools.audioBrowser(chromium),
    args: ['--no-sandbox', '--disable-webgl'] });
  const errors = [];
  const page = await browser.newPage({ viewport: { width: 1200, height: 820 } });
  page.on('pageerror', err => errors.push(err.message));
  await page.goto(server.resolvedUrls.local[0] + '?skipBench=1');
  await page.locator('[data-page="sandbox"]').click();
  await page.waitForFunction(() => window.__DEBUG_METRICS__?.audio.state === 'running');
  const plaque = await page.evaluate(async seed => {
    const api = window.__GAME_API__;
    await api.startRoguelike(seed, { biomeId: 'MINES', starterKit: 'oil' });
    const d = window.__MININOITA__.dungeon, q = d.tower.plaque, p = d.wizard.player;
    if (!q || q.biome !== 'MINES' || d.run.seed !== seed || !d.tower.validation.valid) throw Error('Bad route');
    p.x = q.x - 29 - p.width / 2;
    p.y = q.y + 7 - p.height;
    api.setPaused(false);
    const log = window.plaqueProbe = { rows: [], keys: [] };
    addEventListener('keydown', e => {
      if (!e.repeat) log.keys.push({ code: e.code, trusted: e.isTrusted, t: performance.now() });
    }, true);
    function frame() {
      const { track, state } = window.__DEBUG_METRICS__.audio;
      const { cueId, cueReason, pendingCueId, pendingCueReason } = track;
      const dx = p.x + p.width / 2 - q.x, dy = p.y + p.height / 2 - q.y;
      const archive = JSON.parse(localStorage.getItem('mininoita_lore_v1') || '[]');
      const open = !document.querySelector('.lore-plaque').hidden;
      const hint = !document.querySelector('.lore-plaque-hint').hidden;
      log.rows.push({ dx, dy, open, hint, cueId, cueReason, pendingCueId, pendingCueReason,
        archive, state, t: performance.now(), tick: window.__MININOITA__.sim.ticks });
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
    return q;
  }, seed);
  async function until(predicate) {
    await page.waitForFunction(predicate, undefined, { timeout: 12000 }).catch(async error => {
      throw Error(JSON.stringify(await page.evaluate(() => window.plaqueProbe.rows.slice(-2))), { cause: error });
    });
  }
  await until(() => window.plaqueProbe.rows.at(-1)?.cueId === 'landmark_mines');
  await page.keyboard.down('d');
  await until(() => window.plaqueProbe.rows.at(-1).dx > 8);
  await page.keyboard.up('d');
  await page.keyboard.down('a');
  await until(() => window.plaqueProbe.rows.at(-1).dx < -25);
  await page.keyboard.up('a');
  await page.keyboard.down('d');
  await until(() => window.plaqueProbe.rows.at(-1).dx > -15);
  await page.keyboard.up('d');
  await page.locator('.lore-plaque-hint').waitFor({ state: 'visible', timeout: 4000 });
  const { rows, keys } = await page.evaluate(() => window.plaqueProbe);
  const readable = rows.filter(r => r.hint && Math.hypot(r.dx, r.dy) < 24);
  const passBy = {
    readableFrames: readable.length, archive: rows.at(-1).archive,
    cues: [...new Set(rows.map(r => r.cueId))],
    plaqueCueFrames: rows.filter(r => [r.cueId, r.pendingCueId].includes('lore_plaque')
      || [r.cueReason, r.pendingCueReason].includes('plaque')).length,
    dxRange: [Math.min(...rows.map(r => r.dx)), Math.max(...rows.map(r => r.dx))],
    ticks: [rows[0].tick, rows.at(-1).tick], frames: rows.length,
  };
  assert.ok(readable.some(r => r.dx < 0) && readable.some(r => r.dx > 0));
  assert.ok(rows.some((r, i) => i > rows.indexOf(readable[0]) && !r.hint && r.dx < -24));
  assert.ok(rows.every(r => !r.open && !r.archive.length && r.state === 'running'));
  assert.equal(passBy.plaqueCueFrames, 0);
  assert.deepEqual(keys.map(k => k.code), ['KeyD', 'KeyA', 'KeyD']);
  await page.keyboard.press('e');
  await until(() => {
    const r = window.plaqueProbe.rows.at(-1);
    return r.open && r.cueId === 'lore_plaque' && r.cueReason === 'plaque';
  });
  const activeRead = await page.evaluate(() => {
    const { rows, keys } = window.plaqueProbe;
    const { archive, cueId, cueReason, state, tick } = rows.at(-1);
    return { title: document.querySelector('.lore-title').innerText, archive, cueId, cueReason, state, tick, keys };
  });
  assert.deepEqual(activeRead.keys.map(k => k.code), ['KeyD', 'KeyA', 'KeyD', 'KeyE']);
  assert.ok(activeRead.keys.every(k => k.trusted));
  assert.equal(activeRead.state, 'running');
  assert.deepEqual(activeRead.archive, ['MINES']);
  assert.match(activeRead.title, /勘探残牌/);
  assert.deepEqual(errors, []);
  const report = { passed: true, browser: browser.version(), seed, plaque, passBy, activeRead, errors };
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report));
} finally {
  await browser?.close();
  await server.close();
}
