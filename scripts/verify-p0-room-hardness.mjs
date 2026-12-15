// Real dungeon entry and mouse casting; synthetic wall and floor isolate the regression.
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import tools from './audio-browser.cjs';
import { waitForGame } from './browser-ready.mjs';

const server = await preview({
  build: { outDir: process.env.HOTFIX_DIST || 'dist' },
  preview: { host: '127.0.0.1', port: 0, open: false },
});
let browser;
try {
  browser = await chromium.launch({
    executablePath: tools.audioBrowser(chromium),
    args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const start = new Date('2026-01-01T00:00:00Z');
  await page.clock.install({ time: start });
  await page.clock.pauseAt(new Date(+start + 1000));
  await page.goto(server.resolvedUrls.local[0] + '?skipBench=1');
  await waitForGame(page);
  await page.evaluate(async () => {
    const api = window.__GAME_API__;
    api.setLightingBackend('legacy');
    await api.startRoguelike('P0-ROOM-FIXTURE', { biomeId: 'MINES' });
    // Isolate the synthetic slabs: killing nearby ecologies can legitimately open an ascension mid-volley.
    window.__MININOITA__.dungeon.enemies.reset([]);
    api.setPaused(false);
  });
  await page.clock.fastForward(280);
  // The placed test actor may stand near generated gear; exclude comparison UI from this terrain fixture.
  await page.addStyleTag({ content: '#gearComparison { display: none !important }' });
  const fixture = await page.evaluate(() => {
    const { dungeon, sim, wizard } = window.__MININOITA__;
    const w = sim.world, p = wizard.player;
    if (wizard.wands.slots[0].projectile !== 'SPARK_BOLT') throw Error('wrong initial main wand');
    const x = Math.round(dungeon.layout.spawn.x) + 32, y = Math.round(dungeon.layout.spawn.y);
    const write = (xx, yy, id) => {
      if (w.isBedrock(xx, yy)) throw Error('fixture touches permanent bedrock');
      w.set(xx, yy, id); sim.dirty.paint(xx, yy);
    };
    // Clear only the room interior; leave the terrain below the test slab attached.
    for (let j = y-22; j < y+12; j++) for (let i = x-26; i <= x+50; i++) write(i,j,0);
    const floor = { x: x-20, y: y+12, width: 66, height: 10 };
    const wall = { x: x+26, y: y-20, width: 8, height: 32 };
    for (const r of [floor, wall]) for (let j = r.y; j < r.y+r.height; j++)
      for (let i = r.x; i < r.x+r.width; i++) write(i,j,1);
    // Vertical footing bridges the authored floor to natural stone below the room.
    for (let j = y+22; j < y+58; j++) {
      for (let i = x+23; i < x+34; i++) if (!w.isBedrock(i,j)) write(i,j,1);
    }
    window.qaHardnessHits = [];
    const impact = sim.explosions.onImpact;
    sim.explosions.onImpact = (...args) => {
      if (args[0] === 'blast') window.qaHardnessHits.push(args.slice(1,3));
      impact?.(...args);
    };
    p.x = x; p.y = y; p.vx = p.vy = 0;
    dungeon.camera.snap(w, x+3,y+6); dungeon.updateWindow();
    return { floor, wall, targets: [[wall.x+2,y+5], [x+12,floor.y+4]] };
  });
  const snap = () => page.evaluate(({ floor, wall }) => {
    const { sim, wizard } = window.__MININOITA__, w = sim.world;
    const count = r => {
      let stone = 0;
      for (let y = r.y; y < r.y+r.height; y++)
        for (let x = r.x; x < r.x+r.width; x++) stone += Number(w.mat[y*w.width+x] === 1);
      return stone;
    };
    return { casts: wizard.wands.casts, projectile: wizard.wands.slots[0].projectile,
      pose: [wizard.player.x, wizard.player.y], aim: [wizard.aimX,wizard.aimY],
      hp: wizard.player.hp, pause: window.__GAME_API__.getState().paused,
      casting: wizard.casting, cooldown: wizard.wands.slots[0].cooldown, stone: [count(floor), count(wall)], blasts: window.qaHardnessHits.slice() };
  }, fixture);
  const shoot = async ([x, y]) => {
    const point = await page.evaluate(({ x, y }) => {
      const v = window.__GAME_API__.getState().viewport;
      const r = document.querySelector('#world').getBoundingClientRect();
      const xx = r.left+(x+.5-v.x)*r.width/v.width, yy = r.top+(y+.5-v.y)*r.height/v.height;
      const el = document.elementFromPoint(xx, yy);
      return { x: xx, y: yy, target: el?.id || el?.outerHTML.slice(0,120) };
    }, { x, y });
    assert.equal(point.target, 'world', JSON.stringify(point));
    await page.mouse.move(point.x, point.y);
    await page.mouse.down();
    await page.evaluate(() => window.__GAME_API__.stepTicks(80));
    await page.mouse.up();
    await page.evaluate(() => window.__GAME_API__.stepTicks(12));
    await page.clock.fastForward(34);
  };
  const before = await snap();
  await page.evaluate(() => window.__GAME_API__.stepTicks(40));
  assert.deepEqual((await snap()).stone, before.stone, 'idle control: fixture anchored before shooting');
  await page.keyboard.press('Digit1');
  await shoot(fixture.targets[0]);
  await shoot(fixture.targets[1]);
  const starter = await snap();
  assert.ok(starter.casts >= before.casts + 3, 'initial main actually cast repeatedly');
  assert.deepEqual(starter.stone, before.stone, 'initial main preserves wall and floor');

  // Ordinary fireballs used to erase the impact centre through the shared explosion path.
  await page.evaluate(() => {
    const wands = window.__MININOITA__.wizard.wands;
    wands.startAbyssKit(); // Also retain the existing legacy fireball regression.
    wands.configure(0, 'NONE', 'FIREBALL');
    wands.slots[0].mana = wands.slots[0].manaMax;
    wands.slots[0].cooldown = 0;
  });
  await shoot(fixture.targets[0]);
  await page.evaluate(() => {
    const slot = window.__MININOITA__.wizard.wands.slots[0];
    slot.mana = slot.manaMax;
    slot.cooldown = 0;
  });
  await shoot(fixture.targets[1]);
  const fireball = await snap();
  assert.ok(fireball.blasts.length >= 2, 'fireball positive control: ' + JSON.stringify({before,starter,fireball}));
  assert.deepEqual(fireball.stone, before.stone, 'ordinary fireball blast does not hollow either surface');
  assert.deepEqual(errors, []);
  const report = { before, starter, fireball, errors, browser: browser.version() };
  if (process.argv[2]) await writeFile(process.argv[2], JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report));
} finally {
  await browser?.close();
  await server.close();
}
