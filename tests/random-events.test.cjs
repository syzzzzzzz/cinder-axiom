const assert = require('node:assert/strict');
const { test } = require('node:test');
const M = require('../.test-build/core/materials');
const { dungeon, resume } = require('./expedition.cjs');
const { makeEvent, eventDeck } = require('../.test-build/gameplay/events/RandomEventRegistry');
const { mountEvent } = require('../.test-build/gameplay/events/EventRooms');
const { useEvent, solveEvent, contactEvent } = require('../.test-build/gameplay/events/RandomEventSolvers');
const { attune, lootFactor } = require('../.test-build/gameplay/Expedition');
const { addPart, validateToolbox } = require('../.test-build/gameplay/PartsInventory');
let d;
const x = 500, y = 400;
function fixture(id, roll = 0) {
  d ??= dungeon();
  const w = d.sim.world;
  for (let i = -20; i <= 20; i++) for (let j = -28; j < 2; j++) w.set(x+i,y+j,j >= 0 ? M.STONE : M.AIR,true);
  const q = makeEvent(id, x, y, roll);
  d.run.expedition.events = [q];
  mountEvent(d, q);
  return q;
}
test('Optional rooms: 27 reachable draws; seeded without replacement, cold reload preserves soot & state', async () => {
  const ids = new Set();
  for (let n = 0; n < 256; n++) {
    const deck = eventDeck('trial'+n, 2);
    assert.deepEqual(eventDeck('trial'+n, 2), deck);
    assert.equal(deck.length, new Set(deck).size);
    assert.ok(deck.length > 0 && deck.length <= 2);
    deck.forEach(id => ids.add(id));
  }
  assert.equal(ids.size, 27);
  const game = dungeon('PHYSICAL-ROOMS');
  const events = game.run.expedition.events;
  assert.equal(events.filter(q=>!q.field).length, eventDeck('PHYSICAL-ROOMS',1).length);
  const q = fixture('thermal_altar');
  d.sim.world.set(x,y-2,M.FIRE,true);
  solveEvent(d,q);
  assert.equal(d.run.expedition.cooling, 1);
  const hp = d.wizard.player.hp;
  assert.ok(useEvent(d,fixture('thermal_altar')));
  assert.equal(d.wizard.player.hp, hp-15);
  const kept = await resume(d);
  assert.deepEqual(kept.run.expedition, d.run.expedition);
  assert.equal(useEvent(kept, kept.run.expedition.events[0]), false);
});
test('Electrolysis needs two brine cells + voltage + trapped gas; pressure latch needs actual head', () => {
  const q = fixture('electrolysis_fountain'), w = d.sim.world;
  for (let a = -7; a <= 7; a++) if (a) w.set(x+a,y-2,M.BRINE,true);
  solveEvent(d,q);
  assert.equal(q.progress, 0);
  contactEvent(d,x,y-4,{FIELD_MOD:'electrode'});
  for (let i = 0; i < 10; i++) solveEvent(d,q);
  assert.equal(q.state,'complete');
  assert.ok(d.run.parts.counts.galvanic);
  const scale = fixture('hydrostatic_scale');
  for (let a = 1; a < 8; a++) w.set(x+a,y-2,M.WATER,true);
  solveEvent(d,scale);
  assert.equal(scale.state,'complete');
  assert.equal(w.mat[(y-4)*w.width+x+9],M.AIR);
  assert.ok(d.gear.items.length);
});
test('Mine rescue distinguishes fatal acid/blast; drone mends and refills; diluted acid unlocks three offers', () => {
  for (const [blast, payload] of [[12,'iron'], [0,'acid']]) {
    const q = fixture('trapped_miner');
    contactEvent(d,x,y-5,{PAYLOAD:payload},blast);
    assert.equal(q.state,'failed');
  }
  const q = fixture('trapped_miner');
  contactEvent(d,x,y-5,{FIELD_MOD:'magnet'});
  solveEvent(d,q);
  assert.deepEqual(d.run.savedMiners,[d.run.biomeId]);
  const drone = fixture('unpowered_drone');
  d.wizard.wands.slots[0].charge = 0;
  d.sim.world.set(x+9,y,M.AIR,true);
  contactEvent(d,x,y-3,{FIELD_MOD:'galvanic'});
  solveEvent(d,drone);
  assert.equal(d.wizard.wands.slots[0].charge,90);
  assert.equal(d.sim.world.mat[y*d.sim.world.width+x+9],M.METAL);
  const shop = fixture('acid_trapped_smuggler');
  d.sim.world.set(x,y-5,M.WATER,true);
  for (let i = 0; i < 24; i++) solveEvent(d,shop);
  assert.equal(shop.state, 'shop');
  d.run.gold = 36;
  for (const offset of [-10,0,10]) {
    d.wizard.player.x = x + offset - 3;
    assert.ok(useEvent(d,shop));
    assert.ok(!useEvent(d,shop));
  }
  assert.equal(d.run.gold,0);
  assert.equal(d.run.expedition.rescues,7);
});
test('Seeded wager, water counter, spare-only smelting, magnetic three-sector target', () => {
  const box = fixture('bistable_box');
  d.run.gold = 119;
  assert.ok(useEvent(d,box));
  const danger = fixture('bistable_box',1);
  assert.ok(useEvent(d,danger));
  assert.equal(danger.state,'failed');
  const wet = fixture('bistable_box',3);
  d.sim.brush(x,y-4,1,M.WATER);
  assert.ok(!useEvent(d,wet));
  d.run.gold++;
  assert.ok(useEvent(d,wet));
  assert.ok(wet.quenched);
  const furnace = fixture('overload_smelter');
  addPart(d.run.parts,'iron');
  addPart(d.run.parts,'brine');
  assert.ok(useEvent(d,furnace));
  assert.ok(validateToolbox(d.run.parts));
  assert.ok(d.run.parts.counts.jet);
  d.run.gold = 9;
  for (const sector of [0,60,120]) {
    const q = fixture('magnetic_roulette',sector);
    contactEvent(d,x,y-3,{PAYLOAD:'oil'});
    assert.equal(q.state,'active');
    contactEvent(d,x,y-3,{PAYLOAD:'iron'});
    assert.equal(q.state,'complete');
  }
  assert.equal(d.run.gold,18);
  assert.equal(d.run.ascension.charge,3);
  assert.ok(d.enemies.audioTargets.at(-1).elite);
});
test('Vows: one-floor anoxia, run-long extra shot, two floors of greed without stacking on restore', async () => {
  const q = fixture('glass_cannon_pact');
  d.wizard.player.reset(480,388);
  assert.ok(useEvent(d,q));
  assert.equal(d.wizard.player.maxHp,75);
  attune(d);
  d.wizard.wands.step(d.sim,480,389,540,389,true);
  assert.equal(d.wizard.wands.shots,2);
  assert.ok(useEvent(d,fixture('anoxic_obelisk')));
  assert.ok(useEvent(d,fixture('greed_oil_curse')));
  const saved = await resume(d);
  assert.equal(saved.wizard.player.maxHp,75);
  d.run.floor++;
  attune(d);
  assert.equal(d.wizard.player.airRate,.5);
  assert.equal(lootFactor(d),2);
  d.run.floor += 2;
  attune(d);
  assert.equal(d.wizard.player.airRate,1);
  assert.equal(lootFactor(d),1);
});
