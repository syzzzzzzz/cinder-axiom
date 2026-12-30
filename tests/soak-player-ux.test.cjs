const test = require('node:test');
const assert = require('node:assert/strict');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { WizardLab } = require('../.test-build/gameplay/WizardLab');
const { DungeonLab } = require('../.test-build/gameplay/DungeonLab');
const { localContract } = require('../.test-build/gameplay/DungeonInteractionPrompt');
const { lootAction, collectShownLoot } = require('../.test-build/input/MobileLootAction');
const { liftLimit } = require('../.test-build/ui/FlightFeedback');
const { deathCause } = require('../.test-build/ui/DeathReportBrief');
const { JuiceEffects } = require('../.test-build/ui/JuiceEffects');
const { attachLettering } = require('../.test-build/ui/WorldLettering');
function setup() {
  const d = new DungeonLab(new SimulationEngine(240, 120), new WizardLab());
  d.start('OFFER');
  d.gear.items.length = 0;
  const { player: p, wands } = d.wizard;
  wands.startRigKit();
  const pt = { x: Math.round(p.x + 3), y: Math.round(p.y + 6), beacon: true, price: 0 };
  return { d, wands, p, pt };
}
test('two identical-looking drops keep distinct actions even when order and nearest distance change', () => {
  const { d, pt } = setup();
  const first = { ...pt, kind: 'bottle', bottle: 'OIL' }, twin = { ...first, x: pt.x + 6 };
  d.gear.items.push(first, twin);
  const volume = d.run.anvil.bottles.OIL;
  const shown = lootAction(d, d.gear.nearby);
  assert.equal(shown.gear, first);
  first.x += 10;
  d.gear.items.reverse();
  const live = lootAction(d, d.gear.nearby);
  assert.equal(shown.label, live.label);
  assert.notEqual(shown.id, live.id);
  assert.equal(collectShownLoot(d, shown, live), false);
  assert.equal(d.gear.collect(first), false);
  assert.equal(d.run.anvil.bottles.OIL, volume);
  assert.ok(collectShownLoot(d, live, lootAction(d, d.gear.nearby)));
  assert.deepEqual(d.gear.items, [first]);
  assert.equal(lootAction(d, first).id, shown.id);
  assert.equal(d.run.anvil.bottles.OIL, volume + 1);
});
test('full belt quotes the real replaceable slot, rejects stale slot previews, and returns displaced equipment', () => {
  const { d, wands, pt } = setup();
  const plain = name => ({ ...wands.slots[0], rig: undefined, name });
  const a = plain('已刻印'), b = plain('冻流'), dropped = plain('学徒符杖');
  wands.slots.push(a, b);
  const gear = { ...pt, kind: 'wand', wand: dropped, spell: dropped.projectile };
  d.gear.items.push(gear);
  const shown = lootAction(d, gear), frames = wands.slots.slice(0, 2);
  assert.equal(shown.displaced, a);
  assert.match(shown.label, /3.*已刻印/);
  wands.selected = 3;
  assert.equal(collectShownLoot(d, shown, lootAction(d, gear)), false);
  assert.equal(wands.slots[2], a);
  wands.selected = 0;
  assert.ok(collectShownLoot(d, shown, lootAction(d, gear)));
  assert.deepEqual(wands.slots.slice(0, 2), frames);
  assert.equal(wands.slots[2].name, dropped.name);
  assert.ok(d.gear.items.some(q => q.exchanged && q.wand === a));
});
test('contract hint requires both the actual use radius and a payable/openable state', () => {
  const { d, p, pt } = setup(), r = d.cursed ?? d.contract;
  r.pos.x = pt.x + 114; r.pos.y = pt.y; r.state = 'ready';
  assert.equal(localContract(p, r), false);
  r.pos.x = pt.x + 22;
  assert.equal(localContract(p, r), true);
  for (const status of ['active', 'claimed', 'expired']) {
    r.state = status;
    assert.equal(localContract(p, r), false);
  }
});
test('visible incident summary preserves causal order; lift feedback identifies the limiting physical resource', () => {
  const journal = ['火焰', '火焰', '刚体砸击'];
  assert.equal(deathCause(journal, '刚体砸击'), '最后 2 秒：火焰 ×2 → 刚体砸击');
  assert.deepEqual(journal, ['火焰', '火焰', '刚体砸击']);
  assert.equal(deathCause(['沾油'], '坠落'), '最后 2 秒：沾油 → 坠落');
  assert.equal(liftLimit(true, 90, .3, ''), 'pressure');
  assert.equal(liftLimit(true, 90, 2, 'pressure'), 'pressure');
  assert.equal(liftLimit(true, .5, 80, ''), 'stamina');
  assert.equal(liftLimit(true, 8, 12, 'pressure'), '');
  assert.equal(liftLimit(false, .1, .1, 'pressure'), '');
});
test('repeated blocked shots move one capacitor notice, while combat notices still survive', () => {
  const fx = new JuiceEffects(), ctx = {}, labels = [];
  attachLettering(ctx, (...label) => labels.push(label));
  fx.notify('电容蓄能中', 12, 24);
  fx.notify('碎裂暴击', 24, 18);
  fx.notify('电容蓄能中', 80, 40);
  fx.draw(ctx, 0, 0, 200, 100);
  assert.deepEqual(labels.map(x => x[0]), ['电容蓄能中', '碎裂暴击']);
  assert.equal(labels[0][1], 80);
});
