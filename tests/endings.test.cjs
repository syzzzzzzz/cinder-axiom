const test = require('node:test');
const a = require('node:assert/strict');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const M = require('../.test-build/core/materials');
const { RoguelikeRun } = require('../.test-build/gameplay/RoguelikeRun');
const { DungeonLab } = require('../.test-build/gameplay/DungeonLab');
const { WizardLab } = require('../.test-build/gameplay/WizardLab');
const { generateMacroTower } = require('../.test-build/gameplay/MacroTower');
const { generateBossCathedral } = require('../.test-build/gameplay/BossCathedral');
const { ENDING_KEY, archiveEnding, finalChapter, abyssChoice, canRewrite, endingArchive, unlockReconstruction } =
  require('../.test-build/gameplay/Endings');
const { PARTS } = require('../.test-build/gameplay/ModularWeapons');
const { ARCHIVE_KEY, START_KNOWN, bankParts } = require('../.test-build/gameplay/PartsCodex');
const { allChains } = require('../.test-build/lore/ClueChainRegistry');
const { CLUE_KEY } = require('../.test-build/lore/ClueChainBonuses');
const { nextDrama } = require('../.test-build/gameplay/bosses/BossDramaScript');
const { GameStructures } = require('../.test-build/game/GameStructures');
const { DungeonActorWake } = require('../.test-build/game/DungeonActorWake');
const { LoreDirector } = require('../.test-build/lore/LoreDirector');
const { storeDungeonFrame, restoreDungeonFrame } = require('../.test-build/game/DungeonCheckpoint');

function storage(t) {
  const cache = new Map();
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const value = { getItem: k => cache.get(k), setItem: (k, v) => cache.set(k, v) };
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value });
  t.after(() => old ? Object.defineProperty(globalThis, 'localStorage', old) : delete globalThis.localStorage);
  return cache;
}

test('C3 | only the 20/23 and 18/24 conjunction at D4 qualifies', () => {
  a.ok(canRewrite(4,20,18));
  a.ok(canRewrite(4,23,24));
  a.ok(!canRewrite(4,19,24));
  a.ok(!canRewrite(4,23,17));
  a.ok(!canRewrite(8,23,24));
});

test('C3 | five starter IDs count once; deep relics, duplicate IDs and an incomplete lead never open the gate', t => {
  const cache = storage(t);
  const earned = Object.keys(PARTS).filter(k => !START_KNOWN.includes(k) && k !== 'superrail' && k !== 'thermite');
  a.equal(START_KNOWN.length, 5);
  a.equal(earned.length, 18);
  cache.set(ARCHIVE_KEY, JSON.stringify({ known: ['superrail', 'thermite', 'jet', 'jet'] }));
  a.ok(bankParts(earned.slice(0,14)));
  const counts = Object.fromEntries(allChains.slice(0,18).map(q => [q.id,4]));
  cache.set(CLUE_KEY, JSON.stringify({ version: 1, counts }));
  const run = new RoguelikeRun();
  run.start('collection-gate', { large:true });
  run.jumpToDepth(4);
  a.equal(unlockReconstruction(run), false, '19 core, plus two legendaries');
  a.ok(bankParts([earned[14]]));
  const id = allChains[17].id;
  run.investigation.counts[id] = 3;
  a.equal(unlockReconstruction(run), false, '20 core, 17 complete + 3/4');
  run.investigation.counts[id] = 4;
  a.equal(unlockReconstruction(run), true, '20 core, 18 complete');
});

test('C3 | archive a victory, continue D4 through D8 and D11; never rewind a deep victory to D5', t => {
  const cache = storage(t);
  cache.set(ENDING_KEY, '{');
  a.equal(endingArchive().abyss, false);
  const run = new RoguelikeRun();
  run.start('C3', { large: true });
  const d = { run, boss: { dead: true } };
  run.jumpToDepth(4);
  a.ok(run.reachExit({ hp: 60 }));
  a.equal(finalChapter(d), 'ending_ascend');
  a.ok(run.finishStandard());
  a.ok(archiveEnding('ending_ascend', run));
  a.ok(endingArchive().abyss);
  a.ok(!endingArchive().cosmetics);
  run.state = 'choice';
  a.ok(run.enterAbyss());
  a.equal(run.floor, 5);
  for (const [depth, id] of [[8,'crucible_fission_corona'], [11,'faraday_superconducting']]) {
    run.jumpToDepth(depth);
    d.boss = { dead: false, variantId: id };
    a.ok(!abyssChoice(d));
    d.boss.dead = true;
    a.ok(abyssChoice(d));
    a.ok(run.reachExit({ hp: 60 }, true, abyssChoice(d)));
    a.equal(finalChapter(d), 'ending_abyss_conqueror');
    if (depth === 8) {
      a.ok(run.enterAbyss());
      a.equal(run.floor, 9);
    }
  }
  run.finishStandard();
  a.ok(archiveEnding('ending_abyss_conqueror', run));
  a.ok(endingArchive().ending_abyss_conqueror);
  a.ok(endingArchive().ending_ascend);
  run.debugAssisted = true;
  a.ok(!archiveEnding('ending_true_axiom', run));
  a.ok(!endingArchive().cosmetics);
});

test('C3 | live cathedral fourth phase, real cold save, mixed physical counters, one defeat', async t => {
  const cache = storage(t);
  cache.set(ARCHIVE_KEY, JSON.stringify({ known: Object.keys(PARTS) }));
  const counts = Object.fromEntries(allChains.slice(0,18).map(q => [q.id, 4]));
  cache.set(CLUE_KEY, JSON.stringify({ version: 1, counts }));
  const sim = new SimulationEngine();
  const d = new DungeonLab(sim, new WizardLab(), generateMacroTower, generateBossCathedral);
  d.jumpToBoss();
  const b = d.boss;
  a.ok(b.reconstructionEligible);
  b.core.hurt(300, 'ACID_FLASK');
  b.core.hurt(900, 'SPARK_BOLT');
  a.equal(b.phase, 3);
  b.core.hurt(500, 'SPARK_BOLT');
  a.equal(b.phase, 4);
  a.ok(!b.dead && !b.events.defeats && !d.bossPortal);
  b.core.hurt(1e6, 'SPARK_BOLT');
  a.equal(b.hp, 360);
  const q = b.reconstruction;
  for (let i = 0; i < 180; i++) b.step(d.wizard.player,d.enemies);
  a.equal(q.tremors, 1);
  a.equal(q.fluxPulses, 1);
  a.equal(q.thermalPulses, 1);
  a.ok(sim.world.temp[b.y * sim.world.width + b.x + 37] > 20);
  sim.brush(b.x, b.y, 2, M.WATER);
  for (let i = 0; i < 3; i++) b.step(d.wizard.player,d.enemies);
  a.ok(q.chilled && !q.grounded);
  a.equal(nextDrama(d.tower, 'crucible', b.hp, b.maxHp, true).beat, 3);
  const structures = new GameStructures(sim);
  structures.bind(true); d.bindCombatNotifications();
  const lore = new LoreDirector();
  lore.startRun(d.run.seed); lore.next(); lore.enter(d.tower.biomeId, 4);
  const bytes = await storeDungeonFrame({ dungeon: d, structures, actorWake: new DungeonActorWake(),
    lore: lore.checkpoint(), options: {}, discoveries: [], paused: false, requestedIgnition: false });
  cache.clear();
  const cold = (await restoreDungeonFrame(bytes)).d;
  const boss = cold.boss;
  a.equal(nextDrama(cold.tower, 'crucible', boss.hp, boss.maxHp, true), undefined);
  a.deepEqual(boss.reconstruction, q);
  a.deepEqual(cold.run.investigation.counts, counts);
  boss.core.hurt(500, 'SPARK_BOLT');
  a.equal(boss.hp, 360);
  cold.sim.brush(boss.x, boss.y, 0, M.SPARK);
  for (let i = 0; i < 3; i++) boss.step(cold.wizard.player, cold.enemies);
  a.ok(boss.reconstruction.grounded);
  boss.core.hurt(500, 'SPARK_BOLT');
  boss.core.hurt(500, 'SPARK_BOLT');
  a.equal(boss.events.defeats, 1);
  a.ok(boss.dead);
  a.ok(cold.run.reachExit(cold.wizard.player));
  a.equal(finalChapter(cold), 'ending_true_axiom');
  const legit = new RoguelikeRun();
  legit.start('C3-archive', { large: true });
  legit.jumpToDepth(4);
  a.ok(legit.reachExit({ hp: 80 }) && legit.finishStandard());
  a.ok(archiveEnding('ending_true_axiom', legit));
  a.ok(endingArchive().maxDifficulty && endingArchive().cosmetics);
});
