import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } });
let browser;
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH, headless: true, args: ['--enable-unsafe-swiftshader'],
  });

  const dims = process.env.CONTINUE_VIEWPORT?.split('x').map(Number), mobile = !!dims;
  const [width, height] = dims ?? [1280, 900];
  assert.ok(Number.isInteger(width) && Number.isInteger(height) && width >= 325 && height >= 350);
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: mobile, isMobile: mobile,
    deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(server.resolvedUrls.local[0] + '?skipBench=1');
  await page.waitForFunction(() => !!window.__GAME_API__);
  const expected = await page.evaluate(async () => {
    const api = window.__GAME_API__;
    api.setLightingBackend('legacy');
    await api.startRoguelike('PHASE15-BROWSER-COLD', { chooseKit: false, biomeId: 'MINES' });
    api.setPaused(true);
    const d = window.__MININOITA__.dungeon;
    d.run.gold = 43;
    d.wizard.player.hp = 69;
    const ok = d.wizard.wands.installProgram(0, ['ON_TIMER', 'SPARK_BOLT', 'REVERSE', 'BRINE_ORB']);
    if (!ok) throw Error('Program install rejected');
    const world = d.sim.world, body = d.sim.explosions.rigid;
    if (!body) throw Error('Expected live structural system');
    const indices = new Int32Array(30);
    for (let j = 0, n = 0; j < 5; j++) for (let i = 0; i < 6; i++) {
      const x = d.layout.spawn.x + 48 + i, y = d.layout.spawn.y - 57 + j;
      world.set(x, y, 1); // stable STONE wire ID, diagnostic fragment is not part of the map.
      indices[n++] = world.width * y + x;
    }
    if (body.extract(indices, 0, 0, 0, indices.length) < 0) throw Error('Body diagnostic could not detach');
    api.stepTicks(2);
    return { tick: d.sim.ticks, seed: d.run.seed, width: d.sim.world.width, hp: d.wizard.player.hp,
      gold: d.run.gold, program: d.wizard.wands.slots[0].program,
      rigid: d.sim.explosions.rigid?.bodies.map(b => [b.id, b.n, b.x, b.y, b.vx, b.vy]) };
  });
  async function mobileTap(locator) {
    await locator.waitFor({ state:'visible', timeout:15000 });
    await locator.scrollIntoViewIfNeeded();
    const b = await locator.boundingBox();
    assert.ok(b && b.width > 0 && b.height > 0);
    await page.touchscreen.tap(b.x + b.width/2, b.y + b.height/2);
  }
  if (mobile) {
    const pause = page.locator('#hubPauseLayer');
    if (!await pause.isVisible()) await mobileTap(page.locator('#touch-controls [data-touch-id="pause"]'));
    await pause.waitFor({ state:'visible' });
  } else await page.keyboard.press('Escape');
  await page.waitForFunction(() => {
    const b = document.getElementById('hubContinue');
    return b && !b.hidden && b.textContent === '继续下潜';
  }, null, { timeout: 35000 });
  await page.reload({waitUntil:'domcontentloaded'});
  await page.waitForFunction(() => !!window.__GAME_API__);
  const button = page.locator('#hubContinue');
  await (mobile ? mobileTap(button) : button.click({ timeout: 15000 })).catch(async e => {
    const diagnostics = await page.evaluate(() => {
      const b = document.getElementById('hubContinue'), h = document.getElementById('modeHub');
      return { button: b?.outerHTML, hubVisible: !h?.hidden, saveStatus: document.getElementById('hubSaveStatus')?.textContent };
    });
    throw new Error(JSON.stringify({ diagnostics, errors }), { cause: e });
  });
  await page.waitForFunction(() => window.__MININOITA__?.dungeon?.run?.seed === 'PHASE15-BROWSER-COLD',
    null, { timeout: 25000 }).catch(async e => {
    const status = await page.locator('#hubSaveStatus').textContent();
    throw new Error(JSON.stringify({ status, errors }), { cause: e });
  });
  const actual = await page.evaluate(() => {
    const d = window.__MININOITA__.dungeon;
    return { tick: d.sim.ticks, seed: d.run.seed, width: d.sim.world.width, hp: d.wizard.player.hp,
      gold: d.run.gold, program: d.wizard.wands.slots[0].program,
      rigid: d.sim.explosions.rigid?.bodies.map(b => [b.id, b.n, b.x, b.y, b.vx, b.vy]) };
  });
  assert.deepEqual(actual, expected);
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ viewport: [width, height], mobile, expected, actual, renderer: 'Chromium software', errors }));
} finally {
  await browser?.close();
  server.httpServer.close();
}
