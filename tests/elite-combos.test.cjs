const { test } = require('node:test');
const a = require('node:assert/strict');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const M = require('../.test-build/core/materials');
const { Enemies, Enemy } = require('../.test-build/gameplay/Enemies');
const { Player, pixelAABBBlocked } = require('../.test-build/gameplay/Player');
const { eliteTraits, drawEliteTraits, traitColors } = require('../.test-build/gameplay/EliteTraits');
const { drawEnemySprites } = require('../.test-build/gameplay/EnemySprites');
const { attachLettering } = require('../.test-build/ui/WorldLettering');
const { preparePhysicalContact } = require('../.test-build/gameplay/EnemyPhysicalContact');
const { DungeonLab } = require('../.test-build/gameplay/DungeonLab');
const { WizardLab } = require('../.test-build/gameplay/WizardLab');
const { generateMacroTower } = require('../.test-build/gameplay/MacroTower');
const { generateBossCathedral } = require('../.test-build/gameplay/BossCathedral');
const { validateDungeonMap } = require('../.test-build/gameplay/MapValidator');
const { DungeonActorWake } = require('../.test-build/game/DungeonActorWake');
const { GameStructures } = require('../.test-build/game/GameStructures');
const { LoreDirector } = require('../.test-build/lore/LoreDirector');
const { storeDungeonFrame, restoreDungeonFrame } = require('../.test-build/game/DungeonCheckpoint');
const { packDungeonGraph, unpackDungeonGraph } = require('../.test-build/game/DungeonStateGraph');
const { dungeonSaveTypes } = require('../.test-build/game/DungeonSaveTypes');

const spawn = { kind: 'MIST_DAMPENER', x: 22, y: 46, elite: true };
const pair = e => [e.trait, e.secondaryTrait];
function clone(v) {
  const b = packDungeonGraph(v, dungeonSaveTypes, {});
  return unpackDungeonGraph(b.descriptor, b.data, dungeonSaveTypes, {});
}
function scene(id) {
  const sim = new SimulationEngine(128, 80), enemies = new Enemies(), p = new Player();
  for (let x = 0; x < 128; x++) sim.world.set(x, 56, M.STONE);
  p.reset(96, 44);
  enemies.reset([spawn], 'PAIR-' + id, 2);
  const e = enemies.targets[0];
  return { sim, enemies, p, e };
}
const damage = (e, type) => {
  const hp = e.hp;
  e.hurt(4, '法术', type);
  return hp - e.hp;
};

test('Elite pairs | 14 distinct pairings, independent of patrol order; D1 and old single cores stay single', () => {
  const seen = new Set(), m = new Enemies();
  const normal = { ...spawn, x: 50, elite: false };
  for (let n = 0; n < 160; n++) {
    const seed = 'PAIR-' + n;
    m.reset([spawn, normal], seed, 2);
    const [e, scout] = m.targets;
    a.ok(eliteTraits.includes(e.trait) && eliteTraits.includes(e.secondaryTrait));
    a.notEqual(e.trait, e.secondaryTrait);
    seen.add(pair(e).sort().join('/'));
    a.deepEqual(pair(scout), [undefined, undefined]);
    m.reset([normal, spawn], seed, 2);
    a.deepEqual(pair(m.targets[1]), pair(e));
    m.reset([{ ...spawn, elite: false }, normal], seed, 2);
    a.equal(m.targets[1].timer, scout.timer);
  }
  a.equal(seen.size, 14);
  m.reset([spawn], 'PAIR-2', 1);
  const original = m.targets[0], old = clone(original);
  a.ok(!Object.hasOwn(original, 'secondaryTrait'));
  a.equal(old.secondaryTrait, undefined);
  a.equal(old.trait, new Enemy(spawn.kind, 22, 46, true).trait);
  a.equal(damage(old, 'SPARK_BOLT'), damage(original, 'SPARK_BOLT'));
});

test('Elite pairs | one readable counter line and two distinct glyphs, absent on corpses', () => {
  const { e } = scene(2), labels = [], marks = [];
  const c = { save() {}, restore() {}, translate() {}, scale() {}, rotate() {},
    fillRect(x, y, w, h) { if (w === 7 && h === 9) marks.push(x); } };
  attachLettering(c, (text, _x, _y, kind, accent) => labels.push([text, kind, accent]));
  drawEnemySprites(c, 3, [e]);
  drawEliteTraits(c, [e]);
  a.deepEqual(labels, [['法拉第铁甲＋焦油囊 · 磁通/冷冻', 'trait', traitColors[0]]]);
  a.ok(marks.some(x => x < 0) && marks.some(x => x > 0));
  e.hp = 0;
  drawEliteTraits(c, [e]);
  a.equal(labels.length, 1);
});

test('Elite pairs | wet arc beats mercury resistance; both fields coexist, cold stops the real leak', () => {
  const { sim, e } = scene(1);
  a.deepEqual(pair(e), ['导电体', '电解水银核']);
  preparePhysicalContact(sim, e, 0);
  a.equal(e.mercuryStock, 12, 'no leak before the guard wakes');
  const dry = damage(e, 'CHAIN_LIGHTNING');
  sim.world.set(27, 56, M.BRINE);
  preparePhysicalContact(sim, e, 1);
  a.ok(sim.world.mat.includes(M.SPARK));
  a.equal(sim.world.mat.filter(m => m === M.MERCURY).length, 1);
  a.equal(e.mercuryStock, 11);
  a.ok(damage(e, 'CHAIN_LIGHTNING') > dry * 3);
  sim.world.set(27, 50, M.CRYO_GEL);
  e.stains.step(sim, e.x, e.y, e.width, e.height, false, false);
  e.tick = 18;
  preparePhysicalContact(sim, e, 2);
  a.equal(e.mercuryStock, 11);
  const secondArmor = scene(6).e;
  a.equal(secondArmor.secondaryTrait, '法拉第铁甲');
  a.ok(secondArmor.magneticArmor);
  a.ok(damage(secondArmor, 'FLUX_PULSE') > 8);
});

test('Elite pairs | tar contact, stock, cooldown, freeze and continuation; no overwritten wall', () => {
  const { sim, e } = scene(2);
  const hit = (target, tick) => {
    target.tick = tick;
    damage(target, 'SPARK_BOLT');
    preparePhysicalContact(sim, target, tick);
  };
  sim.world.set(26, 55, M.STONE);
  hit(e, 0);
  a.equal(sim.world.mat[26 + 55 * 128], M.STONE);
  a.equal(sim.world.mat.filter(m => m === M.STICKY_TAR).length, 2);
  e.stains.step(sim, e.x, e.y, e.width, e.height, false, false);
  a.ok(e.stains.movementScale < 1);
  const copy = clone(e);
  a.deepEqual(copy.tarSac, { left: 7, ready: 30 });
  copy.x += 14;
  hit(copy, 29);
  a.equal(copy.tarSac.left, 7);
  copy.stains.brittleTicks = 8;
  hit(copy, 30);
  a.equal(copy.tarSac.left, 7);
  copy.stains.brittleTicks = 0;
  for (let n = 1; n <= 4; n++) { copy.x += 14; hit(copy, 30 * n + 1); }
  a.equal(copy.tarSac.left, 0);
  a.equal(sim.world.mat.filter(m => m === M.STICKY_TAR).length, 9);
});

test('Elite pairs | 30-tick shatter tell survives save, launches real shards once; acid disarms', () => {
  for (const acid of [false, true]) {
    const { sim, e, p, enemies } = scene(9);
    a.equal(e.secondaryTrait, '裂晶亡语');
    if (acid) {
      sim.world.set(24, 48, M.ACID);
      e.stains.step(sim, e.x, e.y, e.width, e.height, false, false);
      a.ok(e.stains.corroded);
    }
    e.hurt(1000, '动量', 'RAIL_IMPULSE');
    enemies.step(sim, p);
    const pool = sim.particles;
    const crystals = () => Array.from(pool.active.slice(0, pool.count)).filter(i => pool.mat[i] === M.CRYSTAL);
    if (acid) { a.equal(crystals().length, 0); a.ok(enemies.deaths.emitted); continue; }
    a.equal(enemies.deaths.active[0].crystalFuse, 29);
    const restored = clone(enemies);
    for (let n = 0; n < 29; n++) restored.step(sim, p);
    a.equal(restored.deaths.emitted, 0);
    restored.step(sim, p);
    a.equal(crystals().length, 4);
    a.equal(restored.deaths.emittedMass, restored.deaths.admittedMass);
    a.equal(restored.kills, 1);
    a.ok(restored.spawnOne(sim, 'MASON_GOLEM', 36, 41));
    const other = restored.targets[0], hp = other.hp;
    let contact = false;
    pool.onShardContact = (x, y, v, m) => {
      const hit = restored.shardContact(x, y, v, m);
      if (hit && m === M.CRYSTAL) contact = true;
      return hit;
    };
    for (let n = 0; n < 5; n++) pool.step();
    a.ok(contact && other.hp < hp);
  }
});

test('Elite pairs | production D1 → D2 → D3, legal patrols, one D4 reinforcement, PHS3 persistence', async () => {
  const sim = new SimulationEngine(480, 270), wizard = new WizardLab();
  const d = new DungeonLab(sim, wizard, generateMacroTower, generateBossCathedral);
  d.start('AUDIT-PLAIN', { large: true });
  a.ok(d.enemies.audioTargets.some(e => e.elite));
  a.ok(d.enemies.audioTargets.every(e => !e.secondaryTrait));
  for (const depth of [2, 3]) {
    a.ok(d.run.reachExit(wizard.player, true));
    a.ok(d.choose(0));
    a.ok(d.descend());
    a.equal(d.run.floor, depth);
    const e = d.enemies.audioTargets.find(q => q.elite);
    a.ok(e && e.trait && e.secondaryTrait);
    a.ok(!pixelAABBBlocked(sim, e.x, e.y, e.width, e.height));
    let reachable = false;
    const map = validateDungeonMap(sim.world, d.tower, poses => {
      reachable = poses.some(q => q.y === e.y + e.height && q.x === e.x + (e.width >> 1));
    });
    a.ok(map.valid && reachable, JSON.stringify({ depth, map, e }));
    console.log('ELITE_ROUTE', depth, d.run.biomeId, ...pair(e), e.x, e.y);
    if (depth !== 2) continue;
    const structures = new GameStructures(sim);
    structures.bind(true); d.bindCombatNotifications();
    const lore = new LoreDirector();
    lore.startRun(d.run.seed); lore.next(); lore.enter(d.run.biomeId, depth);
    const bytes = await storeDungeonFrame({ dungeon: d, structures, actorWake: new DungeonActorWake(),
      lore: lore.checkpoint(), options: {}, discoveries: [], paused: false, requestedIgnition: false });
    const cold = await restoreDungeonFrame(bytes);
    const guard = cold.d.enemies.audioTargets.find(q => q.elite);
    a.deepEqual(pair(guard), pair(e));
    a.equal(guard.mercuryStock, e.mercuryStock);
    a.equal(guard.onWatch, e.onWatch);
    a.equal(guard.hasTrait(e.secondaryTrait), true);
  }
  a.ok(d.jumpToBoss());
  const b = d.boss;
  b.core.hurt(1600, 'SPARK_BOLT');
  b.core.hurt(751, 'SPARK_BOLT');
  a.equal(b.phase, 3);
  for (let i = 0; i < 1440; i++) b.step(wizard.player, d.enemies);
  a.ok(b.events.spawns >= 2 && b.events.spawns <= 3);
  const elites = d.enemies.audioTargets.filter(e => e.elite);
  a.equal(elites.length, 1);
  a.ok(elites[0].secondaryTrait);
  console.log('ELITE_REINFORCEMENT', b.events.spawns, ...pair(elites[0]));
});
