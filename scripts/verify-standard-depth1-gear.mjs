import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import tools from './audio-browser.cjs';

const profiles = {
  DEMOLITIONIST: ['drill', 'iron', 'magnet', 'direct', 'OIL'],
  CRYO_ARCHITECT: ['pulse', 'brine', 'coolant', 'vent', 'CRYO_GEL'],
  BACKDRAFT_PYRO: ['mortar', 'oil', 'igniter', 'delay', 'STICKY_TAR'],
  PRISM_ARCANIST: ['prism', 'brine', 'flux', 'reverse', 'ETHER'],
};
const server = await preview({ build: { outDir: process.env.FLOW_DIST || 'dist' },
  preview: { host: '127.0.0.1', port: 0, open: false } });
let browser;
try {
  browser = await chromium.launch({ executablePath: tools.audioBrowser(chromium),
    args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const profilesObserved = [];
  let lootObserved;
  for (const [id, expected] of Object.entries(profiles)) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    console.log('TEST_PROFILE', id);
    try {
      page.setDefaultTimeout(60000);
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.addInitScript(() => {
        const unlocked = {};
        for (const category of ['T', 'F']) for (let i = 1; i <= 11; i++) {
          unlocked[category + String(i).padStart(2, '0')] = { at: 1, mode: 'SANDBOX' };
        }
        localStorage.setItem('mininoita_compendium_v1', JSON.stringify({ unlocked, bossDefeated: false }));
        localStorage.setItem('cinder.onboarding.v1', 'done');
      });
      const start = new Date('2026-01-01T00:00:00Z');
      await page.clock.install({ time: start });
      await page.clock.pauseAt(new Date(+start + 1000));
      await page.goto(server.resolvedUrls.local[0] + '?skipBench=1');
      await page.waitForFunction(() => !!window.__GAME_API__);
      if (await page.locator('#hubUtility').isVisible()) {
        await page.locator('#hubUtility').click();
        await page.locator('#hubCards [data-page=run]').click();
      }
      await page.locator('#hubSeed').fill('AUDIT-PLAIN');
      await page.locator('#hubRun button[type=submit]').click();
      await page.locator('#runKitPicker details summary').click();
      const card = page.locator('#runKitPicker [data-starter-kit=' + id + ']');
      if (!await card.isVisible()) await page.locator('#starterNext').click();
      assert.equal(await card.isEnabled(), true, id + ' not unlocked from real compendium');
      await card.click();
      await page.clock.fastForward(68);
      const before = await page.evaluate(() => {
        const { dungeon: d, wizard } = window.__MININOITA__, slots = wizard.wands.slots;
        const rig = slots[0].rig;
        return { floor: d.run.floor, world: [d.sim.world.width, d.sim.world.height],
          grammar: !!d.tower?.grammar, boss: !!d.boss, preset: d.tower.biomeId, kit: rig,
          bottle: d.run.openingRecipe?.bottle, bottleCount: d.run.anvil.bottles[d.run.openingRecipe?.bottle],
          disabled: d.run.debugAssisted || d.run.isSandboxed, copies: d.run.parts.counts,
          reserve: slots[1].rig, elites: d.enemies.targets.filter(e => e.elite).length };
      });
      assert.deepEqual([before.kit.CHASSIS, before.kit.PAYLOAD, before.kit.FIELD_MOD, before.kit.COUPLER,
        before.bottle], expected, id);
      assert.deepEqual(before.world, [1600, 960]);
      assert.equal(before.floor, 1);
      assert.equal(before.grammar, true);
      assert.equal(before.boss, false);
      assert.equal(Boolean(before.disabled), false);
      assert.ok(before.elites >= 1 && before.bottleCount >= 1);
      assert.deepEqual(before.reserve, {});
      const alternative = before.kit.PAYLOAD === 'oil' || id === 'PRISM_ARCANIST' ? 'empty' : 'oil';
      await page.locator('#riggingDock [data-rig=bench]').click();
      const bench = page.locator('#rigging-bench');
      await bench.locator('[data-part=' + alternative + ']').click();
      assert.equal(await bench.locator('[data-slot=PAYLOAD][data-mounted]').getAttribute('data-mounted'),
        alternative);
      await bench.locator('[data-rig-action=close]').click();
      await page.clock.fastForward(255);
      const after = await page.evaluate(() => window.__MININOITA__.wizard.wands.slots[0].rig);
      assert.equal(after.PAYLOAD, alternative);
      profilesObserved.push({ id, before, after, errors });
      if (id !== 'PRISM_ARCANIST') continue;
      const fight = await page.evaluate(() => {
        const { dungeon: d, wizard } = window.__MININOITA__, w = d.sim.world, api = window.__GAME_API__;
        const p = wizard.player, enemy = d.enemies.targets.find(e => e.elite);
        // Keep the real elite and all of its HP, resistances and death callbacks. Only stage its pose
        // and a clear firing lane on the already generated world to isolate repeatable aiming.
        const x = Math.floor(p.x), y = Math.floor(p.y), left = x - 5, right = x + 53;
        for (let row = y - 9; row <= y + 11; row++)
          for (let col = left; col <= right; col++) w.set(col, row, 0, true);
        for (let col = left; col <= right; col++) w.set(col, y + 12, 1, true);
        enemy.x = x + 29; enemy.y = y + 12 - enemy.height; enemy.vx = enemy.vy = 0;
        let casts = 0, minHP = enemy.hp;
        const initial = { kind: enemy.kind, hp: enemy.hp, trait: enemy.trait };
        for (let i = 0; i < 36 && !enemy.dead && !p.dead; i++) {
          if (d.run.state !== 'playing') break;
          if (api.castSpellAtWorld(enemy.x + enemy.width / 2, enemy.y + enemy.height / 2)) {
            const counter = wizard.wands.casts;
            api.stepTicks(8);
            if (wizard.wands.casts > counter) casts++;
            minHP = Math.min(minHP, enemy.hp);
          }
        }
        return { initial, minHP, casts, dead: enemy.dead, death: enemy.fatalSource,
          playerAlive: !p.dead, kills: d.enemies.kills, parts: { ...d.run.parts.counts },
          drops: d.gear.items.filter(i => i.beacon).map(i => ({
            kind: i.kind, part: i.part, affix: i.wand?.affix, name: i.wand?.name, x: i.x, y: i.y,
          })) };
      });
      assert.ok(fight.dead && fight.playerAlive && fight.kills > 0 && fight.casts > 0, JSON.stringify(fight));
      assert.equal(fight.minHP, 0);
      const part = fight.drops.find(q => q.kind === 'part');
      const relic = fight.drops.find(q => q.kind === 'wand' && q.affix);
      assert.ok(part && relic, JSON.stringify(fight));
      const collect = async object => {
        const check = await page.evaluate(({ x, y }) => {
          const { dungeon: d, wizard } = window.__MININOITA__;
          wizard.player.x = x - 3; wizard.player.y = y - 6;
          return d.gear.nearby && { kind: d.gear.nearby.kind, part: d.gear.nearby.part };
        }, object);
        assert.equal(check.kind, object.kind);
        await page.keyboard.press('e');
      };
      await collect(part);
      assert.equal(await page.evaluate(id => window.__MININOITA__.dungeon.run.parts.counts[id], part.part),
        (fight.parts[part.part] ?? 0) + 1);
      await collect(relic);
      const equipped = await page.evaluate(() => {
        const w = window.__MININOITA__.wizard.wands, item = w.slots[w.selected];
        return { index: w.selected, name: item.name, affix: item.affix, projectile: item.projectile,
          stock: Object.assign({}, window.__MININOITA__.dungeon.run.parts.counts) };
      });
      assert.equal(equipped.index, 2);
      assert.equal(equipped.affix, relic.affix);
      await page.evaluate(() => {
        const { dungeon: d, wizard } = window.__MININOITA__;
        wizard.player.x = d.layout.spawn.x; wizard.player.y = d.layout.spawn.y;
      });
      await page.clock.fastForward(42);
      await page.locator('#riggingDock [data-rig=bench]').click();
      await bench.locator('[data-rig-action=relics]').click();
      await bench.locator('.wi-forge summary').click();
      await bench.getByRole('button', { name: '装入当前法杖', exact: true }).click();
      const program = await page.evaluate(() => window.__MININOITA__.wizard.wands.slots[2].program);
      assert.deepEqual(program, ['ON_HIT', 'SPARK_BOLT', 'REVERSE', 'BRINE_ORB']);
      await bench.locator('[data-rig-action=close]').click();
      lootObserved = { fight, part, relic, equipped, program };
      assert.deepEqual(errors, []);
    } finally { await page.close(); }
  }
  assert.equal(profilesObserved.length, 4);
  assert.ok(lootObserved);
  for (const row of profilesObserved) { assert.deepEqual(row.errors, []); console.log(JSON.stringify(row)); }
  console.log(JSON.stringify({ lootObserved }));
  if (process.argv[2]) await writeFile(process.argv[2], JSON.stringify({ profilesObserved, lootObserved }, null, 2));
} finally {
  await browser?.close();
  await new Promise(done => server.httpServer.close(done));
}
