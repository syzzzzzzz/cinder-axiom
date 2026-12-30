import assert from 'node:assert/strict';
import { waitForGame } from './browser-ready.mjs';

export async function checkHandset(browser, url, seed, biome) {
  const context = await browser.newContext({
    viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true,
  });
  const page = await context.newPage();
  const issues = [];
  page.on('pageerror', e => issues.push(e.message));
  try {
    await page.goto(url + '?skipBench=1&touch=1&native=android&lang=zh');
    await waitForGame(page);
    await page.evaluate(async ({ seed, biome }) => {
      const api = window.__GAME_API__;
      api.setLightingBackend('legacy');
      await api.startRoguelike(seed, { biomeId: biome, starterKit: 'oil' });
      api.setPaused(false);
    }, { seed, biome });
    const belt = page.locator('#touch-controls [data-touch-id=wand2]');
    const main = page.locator('#touch-controls [data-touch-id=wand1]');
    await page.locator('#touch-controls[data-compact=true][data-mode=play]').waitFor({state:'visible'});
    assert.equal(await main.isVisible(), true);
    assert.equal(await belt.isVisible(), false, 'the empty frame has no compact touch control');
    await page.locator('#riggingDock [data-rig=reload]').tap();
    await page.waitForFunction(() => window.__MININOITA__.wizard.wands.slots[0].rig.PAYLOAD === 'oil');
    const state = await page.evaluate(() => {
      const { wizard } = window.__MININOITA__;
      const hp = document.querySelector('#wizardHUD').getBoundingClientRect();
      const bar = document.querySelector('#essence-bar').getBoundingClientRect();
      const belt = document.querySelector('#touch-controls [data-touch-id=wand2]').getBoundingClientRect();
      const inside = (r, t) => r.left < t.right && r.right > t.left && r.top < t.bottom && r.bottom > t.top;
      return { slots: wizard.wands.slots.length, selected: wizard.wands.selected,
        barSize: [bar.width, bar.height], hpInside: hp.left >= 0 && hp.top >= 0 && hp.right <= innerWidth,
        barOverTouch: inside(bar, belt) };
    });
    assert.equal(state.slots, 2);
    assert.equal(state.selected, 0);
    assert.ok(state.barSize.every(x => x > 0) && state.hpInside && !state.barOverTouch, JSON.stringify(state));

    // Call the production elite-drop generator and stage the player beside the relic.
    // The desktop route separately proves unassisted combat drops and keyboard pickup.
    const generated = await page.evaluateHandle(() => {
      const { dungeon: d, wizard } = window.__MININOITA__, p = wizard.player;
      const n = d.gear.items.length;
      d.gear.drop(p.x + 9, p.y + 9, true);
      const q = d.gear.items.slice(n).find(q => q.kind === 'wand' && q.wand?.affix);
      if (!q) throw Error('no authored elite relic');
      p.x = q.x - 3;
      return q;
    });
    const relic = await generated.evaluate(q => ({ name: q.wand.name, affix: q.wand.affix }));
    const selector = '#touch-controls [data-touch-id=interact][data-field=gear]';
    const pickup = page.locator(selector);
    const label = '取 ' + relic.name + '\n装入槽 3';
    await page.waitForFunction(({q, selector, label}) => {
      const d = window.__MININOITA__.dungeon, node = document.querySelector(selector);
      return d.gear.nearby === q && d.gear.items.includes(q) && node?.innerText === label && !!node.dataset.lootId;
    }, {q:generated, selector, label});
    await pickup.waitFor({state:'visible'});
    const offer = await pickup.evaluate((node, name) => {
      const box = node.getBoundingClientRect();
      const text = node.firstChild, start = text.textContent.indexOf(name);
      const range = document.createRange();
      range.setStart(text, start); range.setEnd(text, start + name.length);
      const ink = Array.from(range.getClientRects(), r => r.width > 0 && r.height > 0 &&
        r.x >= 0 && r.right <= innerWidth && r.y >= 0 && r.bottom <= innerHeight);
      return { id:node.dataset.lootId, name:node.innerText, aria:node.getAttribute('aria-label'), ink,
        tappable:node.contains(document.elementFromPoint(box.x + box.width/2, box.y + box.height/2)) };
    }, relic.name);
    assert.ok(offer.id && offer.ink.length && offer.ink.every(Boolean) && offer.tappable, JSON.stringify(offer));
    assert.equal(offer.name, label);
    assert.equal(offer.aria, label);
    // Bind the actual tap to the visible identity, never to whichever item becomes nearest next.
    await page.locator(selector + '[data-loot-id=' + JSON.stringify(offer.id) + ']').tap();
    assert.ok(!await generated.evaluate(q => window.__MININOITA__.dungeon.gear.items.includes(q)));
    await generated.dispose();
    await belt.waitFor({state:'visible'});
    assert.equal(await belt.textContent(), '3');
    const selected = () => page.evaluate(() => {
      const w = window.__MININOITA__.wizard.wands;
      return { index: w.selected, name: w.slots[w.selected].name, affix: w.slots[w.selected].affix };
    });
    assert.deepEqual(await selected(), { index: 2, ...relic });
    assert.ok(!await belt.isDisabled());
    await main.tap();
    assert.equal((await selected()).index, 0);
    await belt.tap();
    const selectedAgain = await selected();
    assert.deepEqual(selectedAgain, { index: 2, ...relic });
    assert.equal(await belt.evaluate(e => {
      const b = e.getBoundingClientRect(), r = document.querySelector('#essence-bar').getBoundingClientRect();
      return b.left < r.right && b.right > r.left && b.top < r.bottom && b.bottom > r.top;
    }), false);
    assert.deepEqual(issues, []);
    return { ...state, emptySecondaryHidden: true, relic: selectedAgain, lootId: offer.id, removedFromGround: true, viewport: [844, 390],
      method: 'Playwright touch emulation; not a handset' };
  } finally {
    await context.close();
  }
}
