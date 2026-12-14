const { test } = require('node:test');
const assert = require('node:assert/strict');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { WizardLab } = require('../.test-build/gameplay/WizardLab');
const { DungeonLab } = require('../.test-build/gameplay/DungeonLab');
const { takeAscension, stepAscension, ESSENCE_CAP } = require('../.test-build/gameplay/Ascension');
const { PORTABLE_WELDER } = require('../.test-build/gameplay/PartsInventory');
const { powers } = require('../.test-build/gameplay/AscensionPowers');
const { storeDungeonFrame, restoreDungeonFrame } = require('../.test-build/game/DungeonCheckpoint');
const { LoreDirector } = require('../.test-build/lore/LoreDirector');
const { DungeonActorWake } = require('../.test-build/game/DungeonActorWake');
const { GameStructures } = require('../.test-build/game/GameStructures');

function fixture() {
  const sim = new SimulationEngine(), wizard = new WizardLab(), d = new DungeonLab(sim, wizard);
  // Keep the save test small; production 1600×960 generation and controls are covered in verify-rogue-flow.
  d.start('ESSENCE');
  d.run.start('ESSENCE', { large: true });
  wizard.wands.startAbyssKit(); // Preserve explicit legacy-save coverage.
  d.run.ascension.owned.length = 0;
  d.bindCombatNotifications();
  const p = wizard.player;
  d.gear.items.length = 0;
  d.tower = { ...d.layout, encounters: [{ x: p.x + 14, y: p.y + 4 }] };
  d.enemies.reset(Array.from({ length: 3 }, (_, i) =>
    ({ kind: 'GAS_STALKER', x: p.x + 55 + i * 12, y: p.y, encounter: 0 })));
  return d;
}

test('Clearing a real cohort pays once, magnets double environmental credit and opens the paused choice', () => {
  const d = fixture(), w = d.wizard.wands, a = d.run.ascension;
  const sounds = [];
  d.onAudioCue = cue => sounds.push(cue);
  const [x, y, z] = d.enemies.audioTargets;
  x.hurt(500, 'SPARK_BOLT');
  d.step();
  assert.equal(d.gear.items.some(q => q.beacon), false);
  assert.equal(a.orbs[0].value, 1);
  assert.equal(a.charge, 0);
  assert.ok(d.enemies.coinCount >= 3);
  y.hurt(500, '火焰');
  z.hurt(500, '环境碎片');
  d.step();
  assert.equal(d.run.envKills, 2);
  assert.deepEqual(a.orbs.map(o => o.value), [1, 2, 2]);
  const lamps = d.gear.items.filter(q => q.beacon);
  assert.equal(lamps.length, 1);
  assert.equal(lamps[0].wand.rarity, 'uncommon');
  assert.equal(lamps[0].wand.modifier, 'TRIGGER_LIGHTNING');
  assert.ok(d.tower.encounters[0].cleared);
  const p = d.wizard.player;
  d.gear.items.unshift({ kind:'bottle', bottle:'OIL', price:0, x:p.x + 3, y:p.y + 6 });
  assert.equal(d.gear.nearby, lamps[0]);
  assert.ok(d.enter());
  assert.equal(w.slots.length, 3);
  assert.equal(w.selected, 2);
  assert.equal(w.slots[2], lamps[0].wand);
  assert.equal(d.gear.items.some(q => q.beacon), false);
  assert.equal(takeAscension(d, 0), false);
  for (let i = 0; i < 35; i++) d.step();
  assert.equal(d.run.state, 'ascend');
  assert.equal(a.charge, ESSENCE_CAP);
  assert.equal(a.orbs.length, 0);
  assert.equal(sounds.filter(cue => cue === 'essence').length, 3);
  const tick = d.run.activeTicks;
  d.step();
  assert.equal(d.run.activeTicks, tick);
  assert.equal(new Set(a.offers).size, 3);
  assert.equal(a.offers[0], 'double');
  assert.equal(takeAscension(d, 3), false);
  assert.ok(takeAscension(d, 0));
  assert.equal(takeAscension(d, 1), false);
  assert.equal(d.run.state, 'playing');
  assert.equal(a.charge, 0);
  assert.deepEqual(a.owned, ['double']);
  w.step(d.sim, 70, 35, 125, 35, true);
  assert.equal(w.shots, 2, 'equipped beacon must respond to ascension on the next cast');
});

test('Elite-only kills pay even at incidental item budget; fill slot 4 then replace only the current slot', () => {
  const d = fixture(), w = d.wizard.wands, p = d.wizard.player;
  const starters = [...w.slots];
  for (let i = 0; i < 96; i++) d.gear.items.push({ kind:'scroll', spell:'CRYO_JET', price:0, x:300, y:90 });
  d.enemies.reset([{ kind:'GAS_STALKER', x:p.x + 15, y:p.y, elite:true }]);
  d.enemies.targets[0].hurt(500, 'SPARK_BOLT');
  d.step();
  const staff = d.gear.nearby.wand;
  assert.equal(staff.rarity, 'rare');
  assert.ok(d.gear.collect());
  for (let i = 0; i < 2; i++) {
    d.gear.drop(p.x + 5, p.y, true);
    const next = d.gear.nearby.wand;
    assert.ok(d.gear.collect());
    assert.equal(w.selected, 3);
    assert.equal(w.slots[3], next);
    assert.equal(w.slots[2], staff);
    assert.deepEqual(w.slots.slice(0, 2), starters);
    assert.equal(w.slots.length, 4);
  }
});

test('Seeded drafts carry overflow and never repeat unlocked powers, even in the abyss', () => {
  const d = fixture(), a = d.run.ascension;
  const available = powers.filter(p => p.id !== PORTABLE_WELDER);
  a.charge = available.length * 5 + 8;
  for (let i = 0; i <= available.length; i++) {
    for (let j = 0; j < 25; j++) stepAscension(d);
    assert.equal(new Set(a.offers).size, 3);
    assert.ok(a.offers.every(q => !a.owned.includes(q)));
    assert.ok(takeAscension(d, 0));
  }
  assert.equal(a.charge, 3);
  assert.deepEqual(new Set(a.owned), new Set(available.map(q => q.id)));
  d.start('FRESH');
  assert.equal(d.run.ascension.charge, 0);
  assert.deepEqual(d.wizard.wands.ascensions, []);
});

test('PHS3 Continue restores airborne orbs, claimed powers and a four-wand loadout without double credit', async () => {
  const d = fixture(), g = new GameStructures(d.sim), lore = new LoreDirector(), p = d.wizard.player;
  d.tower = null;
  d.run.ascension.owned.push('double');
  d.run.ascension.level = 1;
  for (let i = 0; i < 2; i++) {
    d.gear.drop(p.x, p.y, true);
    assert.ok(d.gear.collect());
  }
  d.enemies.reset([{ kind:'GAS_STALKER', x: p.x + 70, y: p.y }]);
  d.enemies.targets[0].hurt(500, '环境断链');
  d.step();
  g.bind(true);
  lore.startRun(d.run.seed);
  const bytes = await storeDungeonFrame({
    dungeon:d, structures:g, actorWake:new DungeonActorWake(), lore:lore.checkpoint(), options:{},
    discoveries:[], paused:false, requestedIgnition:false,
  });
  const restored = (await restoreDungeonFrame(bytes)).d;
  const w = restored.wizard.wands, a = restored.run.ascension;
  assert.equal(w.slots.length, 4);
  assert.equal(w.selected, 3);
  assert.equal(w.ascensions, a.owned);
  assert.deepEqual(w.ascensions, ['double']);
  assert.equal(a.orbs.length, 1);
  for (let i = 0; i < 45; i++) restored.step();
  assert.equal(a.earned, 2);
  assert.equal(a.charge, 2);
});
