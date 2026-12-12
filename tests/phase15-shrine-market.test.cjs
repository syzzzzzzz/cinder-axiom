const assert = require('node:assert/strict');
const { test } = require('node:test');
const { GroundGearPool } = require('../.test-build/gameplay/GroundGear');
const { RoguelikeRun } = require('../.test-build/gameplay/RoguelikeRun');
const { Wands } = require('../.test-build/gameplay/Wands');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');

function shrine(seed) {
  const r = new RoguelikeRun(), w = new Wands(), s = new SimulationEngine(160, 90);
  r.start(seed);
  r.chooseKit(w, 'oil');
  const player = { x: 10, y: 10, hp: 50 };
  const gear = new GroundGearPool({ run: r, wizard: { player, wands: w }, sim: s, layout: { spawn: player } });
  gear.floor();
  assert.ok(r.reachExit(player));
  gear.restX = 72;
  return { r, w, gear };
}

test('new shrine stock is deterministic and offers distinct tiers without changing the free reward', () => {
  const a = shrine('MKT-14'), b = shrine('MKT-14');
  assert.deepEqual(a.gear.market, b.gear.market);
  const [first, second, scroll, staff] = a.gear.market;
  assert.deepEqual(a.gear.market.map(q => q.kind), ['bottle', 'bottle', 'scroll', 'wand']);
  assert.ok(first.bottle !== second.bottle && first.price < scroll.price && scroll.price < staff.price);
  assert.equal(a.r.choices.length, 3);
});

test('buy once, exact gold debit, block stale offers, distance and already learned spell', () => {
  const { gear, r } = shrine('MKT-16');
  const [q, , scroll] = gear.market;
  const bottles = r.anvil.bottles[q.bottle];
  r.gold = q.price - 1;
  assert.equal(gear.buy(q), false);
  assert.equal(r.gold, q.price - 1);
  r.gold = q.price;
  gear.restX = 44;
  assert.equal(gear.buy(q), false);
  gear.restX = 72;
  assert.ok(gear.buy(q));
  assert.equal(r.gold, 0);
  assert.equal(r.anvil.bottles[q.bottle], bottles + 1);
  assert.equal(gear.buy(q), false);
  r.gold = scroll.price + 1;
  r.learnSpell(scroll.spell);
  assert.equal(gear.buy(scroll), false);
  assert.equal(r.gold, scroll.price + 1);
});
