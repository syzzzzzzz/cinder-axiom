// Strict dist browser regression. Only the prerequisites are staged: item piles, full belt and lethal damage.
// Every acquisition, contract claim and restart uses the real controls in a standard game entered from its title.
import assert from 'node:assert/strict';
import { preview } from 'vite';
import { chromium } from 'playwright-core';
import tools from './audio-browser.cjs';

const server = await preview({ build: { outDir: process.env.FLOW_DIST || 'dist' },
  preview: { host: '127.0.0.1', port: 0, open: false } });
let browser;
const selector = '#touch-controls[data-mode=play][data-compact=true] [data-touch-id=interact]';
try {
  browser = await chromium.launch({ executablePath: tools.audioBrowser(chromium),
    args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  for (const [width, height, dpr] of [[844, 390, 2], [915, 412, 2.625]]) {
    const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr,
      hasTouch: true, isMobile: true, locale: 'zh-CN' });
    const page = await ctx.newPage(), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(90000);
    const end = Date.now() + 240000;
    const until = async (check, label) => {
      for (let i = 0; i < 450 && Date.now() < end; i++) {
        if (await check()) return;
        await page.clock.fastForward(34);
        await page.waitForTimeout(30);
      }
      throw Error('Timed out waiting for ' + label + ': ' + JSON.stringify(await page.evaluate(() => ({
        mode: document.body.dataset.mode, hud: document.querySelector('[data-touch-id=interact]')?.outerHTML,
        state: window.__MININOITA__?.dungeon?.run.state, dialog: document.querySelector('dialog[open]')?.id,
      }))));
    };
    const tap = async loc => {
      const b = await loc.boundingBox();
      assert.ok(b && b.width && b.height, 'must be genuinely visible');
      const pt = [b.x + b.width / 2, b.y + b.height / 2];
      assert.ok(await loc.evaluate((n, xy) => n.contains(document.elementFromPoint(...xy)), pt), 'target occluded');
      await page.touchscreen.tap(...pt);
    };
    const date = new Date('2026-01-01T00:00:00Z');
    await page.clock.install({ time: date });
    await page.clock.pauseAt(new Date(+date + 2000));
    await page.goto(server.resolvedUrls.local[0] + '?skipBench=1&native=android&touch=1&lang=zh');
    await until(() => page.evaluate(() => !!window.__GAME_API__), 'bundle boot');
    await tap(page.locator('#hubStart'));
    const playing = () => page.evaluate(() => document.body.dataset.mode === 'ROGUELIKE' &&
      !document.querySelector('.floor-loading') && window.__MININOITA__?.dungeon?.run.state === 'playing');
    await until(playing, 'real menu start');
    const prior = await page.evaluate(() => {
      const { dungeon: d, wizard: { player: p, wands } } = window.__MININOITA__;
      const pt = { x: Math.round(p.x + 3), y: Math.round(p.y + 6), price: 0, beacon: true };
      d.gear.items.length = 0;
      const plain = (name, projectile) => ({ ...wands.slots[0], rig: undefined, name, projectile });
      wands.slots.push(plain('冻流', 'CRYO_JET'), plain('导雷', 'CHAIN_LIGHTNING'));
      wands.selected = 0;
      d.gear.items.push({ ...pt, kind: 'wand', wand: plain('学徒符杖', 'SPARK_BOLT'), spell: 'SPARK_BOLT' },
        { ...pt, x: pt.x + 8, kind: 'part', part: 'flux' });
      p.stains.brittle = 75;
      return { seed: d.run.seed, existing: d.run.parts?.counts.flux ?? 0 };
    });
    const action = page.locator(selector);
    const actionState = () => action.evaluate(n => ({
      id: n.dataset.lootId, label: n.innerText, rect: n.getBoundingClientRect().toJSON(),
      clipped: n.scrollWidth > n.clientWidth + 1 || n.scrollHeight > n.clientHeight + 1,
    }));
    const hasLabel = text => action.count().then(async n => n > 0 && (await action.innerText()).includes(text));
    await until(() => hasLabel('学徒符杖'), 'named full-belt offer');
    const first = await actionState();
    assert.match(first.label, /替换 3 · 冻流/);
    assert.ok(first.id && !first.clipped, JSON.stringify(first));
    assert.equal(await page.locator('#gearComparison').isVisible(), false);
    await tap(action);
    await until(() => hasLabel('交变磁通线圈'), 'second named loot, after touching first');
    const second = await actionState();
    assert.ok(second.id && second.id !== first.id && !second.clipped, JSON.stringify(second));
    assert.deepEqual(await page.evaluate(() => {
      const d = window.__MININOITA__.dungeon;
      return [d.wizard.wands.slots[2].name, d.gear.items.some(q => q.exchanged && q.wand.name === '冻流')];
    }), ['学徒符杖', true]);
    await tap(action);
    await until(() => page.evaluate(value => window.__MININOITA__.dungeon.run.parts.counts.flux === value + 1,
      prior.existing), 'actual second acquisition');
    // Only reposition the existing contract. No fake HUD, grant or reward path.
    const gold = await page.evaluate(() => {
      const { dungeon: d, wizard: { player: p } } = window.__MININOITA__;
      d.gear.items.length = 0;
      d.cursed.state = 'ready';
      d.cursed.pos.x = p.x + 117; d.cursed.pos.y = p.y + 6;
      return d.run.gold;
    });
    await page.clock.fastForward(90);
    const remote = await action.innerText();
    assert.ok(!remote.includes('领取'));
    assert.ok(!await page.evaluate(() => document.body.innerText.includes('领取诅咒宝藏')));
    await page.evaluate(() => {
      const d = window.__MININOITA__.dungeon, p = d.wizard.player;
      d.cursed.pos.x = p.x + 3; d.cursed.pos.y = p.y + 6;
    });
    await until(() => hasLabel('领取'), 'arrival at the actual contract');
    await tap(action);
    await until(() => page.evaluate(g => {
      const d = window.__MININOITA__.dungeon;
      return d.cursed.state === 'claimed' && d.run.gold >= g + d.cursed.reward;
    }, gold), 'contract paid');
    await page.evaluate(() => {
      const p = window.__MININOITA__.dungeon.wizard.player;
      p.hp = 1; p.hurt(500, '刚体砸击');
    });
    await until(() => page.locator('#hubDeath').isVisible(), 'actual incident screen');
    const death = await page.evaluate(() => {
      const r = s => {
        const b = document.querySelector(s).getBoundingClientRect();
        return [b.top, b.bottom];
      };
      return { title: r('#hubDeathTitle'), cause: r('#hubDeathCause'), restart: r('#hubDeathFresh'),
        text: document.querySelector('#hubDeathCause').textContent, focused: document.activeElement.id,
        panelScroll: document.querySelector('.incident-panel').scrollTop };
    });
    assert.equal(death.focused, 'hubDeathTitle');
    assert.equal(death.panelScroll, 0);
    assert.match(death.text, /刚体砸击/);
    for (const [top, bottom] of [death.title, death.cause, death.restart]) assert.ok(top >= 0 && bottom <= height);
    await page.keyboard.press('Shift+Tab');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'hubDeathSeed');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'hubDeathFresh');
    await tap(page.locator('#hubDeathFresh'));
    await until(() => playing().then(async yes => yes && await page.evaluate(seed =>
      window.__MININOITA__.dungeon.run.seed !== seed && !document.querySelector('.floor-loading'), prior.seed)),
    'new playable run');
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ viewport: [width, height], dpr, first, second, remote, claim: 'paid',
      death, restart: 'new seed entered by touch', errors }));
    await ctx.close();
  }
} finally {
  await browser?.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
