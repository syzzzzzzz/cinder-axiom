const test = require('node:test');
const assert = require('node:assert/strict');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { DungeonLab } = require('../.test-build/gameplay/DungeonLab');
const { WizardLab } = require('../.test-build/gameplay/WizardLab');
const { generateMacroTower } = require('../.test-build/gameplay/MacroTower');
const { stockFirstDepth } = require('../.test-build/gameplay/FirstDepthPacing');
const { enemyStats } = require('../.test-build/gameplay/EnemyBody');
const { validateDungeonMap } = require('../.test-build/gameplay/MapValidator');
const feedback = require('../.test-build/gameplay/DungeonFeedback');
const { placeFirstLesson, lessonFor, firstLessonPrompt } = require('../.test-build/gameplay/DungeonLesson');
const M = require('../.test-build/core/materials');

test('AUDIT-PLAIN Corrosive opener contains real reachable gold and two protected nonelite encounters', () => {
  const dungeon = new DungeonLab(new SimulationEngine(480, 270), new WizardLab(), generateMacroTower);
  dungeon.start('AUDIT-PLAIN', { large: true, biomeId: 'CORROSIVE' });
  const d = dungeon.tower, p = dungeon.wizard.player;
  assert.equal(d.validation.valid, true);
  assert.equal(validateDungeonMap(dungeon.sim.world, d).valid, true);
  const cache = d.chests.at(-1);
  assert.ok(Math.hypot(cache.x - p.x - 3, cache.y - p.y - 6) < 44);
  const pair = d.enemies.slice(-2).map(e => {
    const [w, h] = enemyStats[e.kind];
    const distance = Math.hypot(e.x + w / 2 - p.x, e.y + h / 2 - p.y);
    assert.ok(distance > 96 && distance <= 310 && !e.elite, JSON.stringify(e));
    return e.kind;
  });
  assert.deepEqual(pair, ['GAS_STALKER', 'ACID_CARRIER']);
  assert.ok(dungeon.ambient >= .31);
  // Open via the real interaction after entering the legal apron; no direct gold credit.
  p.x = cache.x - 3;
  p.y = cache.y - 8;
  assert.equal(dungeon.enter(), true);
  assert.equal(dungeon.run.gold, 10);
  assert.match(feedback.dungeonFeedback(dungeon).gold.label, /\+10 金币/);
});

test('opener placement uses measured poses and leaves terrain byte-exact', () => {
  const sim = new SimulationEngine(400, 120);
  for (let x = 2; x < 398; x++) sim.world.set(x, 62, M.STONE);
  const layout = { spawn: { x: 80, y: 50 }, exit: { x: 370, y: 46 }, depth: 1,
    biomeId: 'MINES', grammar: {}, chests: [], enemies: [], entities: [] };
  const poses = Array.from({ length: 23 }, (_, i) => ({ x: 24 + i * 16, y: 62 }));
  const before = sim.world.mat.slice();
  stockFirstDepth(sim.world, layout, poses);
  assert.equal(layout.chests.length, 1);
  assert.deepEqual(layout.enemies.map(v => v.kind), ['OIL_SLIME', 'POWDER_BEETLE']);
  assert.deepEqual(sim.world.mat, before);
  const later = { ...layout, depth: 2, chests: [], enemies: [], entities: [] };
  stockFirstDepth(sim.world, later, poses);
  assert.deepEqual(later.chests, []);
  assert.deepEqual(later.enemies, []);
});

test('lesson displays only a nearby live prop, not a global list of bindings', () => {
  const sim = new SimulationEngine(180, 120), wizard = new WizardLab();
  const d = { sim, wizard, layout: { spawn: { x: 22, y: 58 } }, tower: { grammar: {}, chests: [] },
    run: { floor: 1, state: 'playing' }, gear: { items: [] }, chestNearby: -1 };
  for (let x = 2; x < 178; x++) sim.world.set(x, 70, M.STONE);
  placeFirstLesson(d);
  const lesson = lessonFor(d);
  assert.ok(lesson.x >= d.layout.spawn.x + 40);
  wizard.player.reset(22, 58);
  assert.equal(firstLessonPrompt(d), undefined);
  wizard.player.reset(lesson.x + 4 - 3, lesson.y - 12);
  assert.equal(firstLessonPrompt(d), '[G] 瞄向油槽，灌装油');
  sim.world.set(lesson.x + 5, lesson.y - 1, M.AIR);
  assert.equal(firstLessonPrompt(d), undefined);
  d.chestNearby = 0;
  assert.equal(firstLessonPrompt(d), undefined);
});

test('hazard semantics match actual damage source and never charge HP for a pressure readout', () => {
  const sim = new SimulationEngine(120, 80), wizard = new WizardLab(), p = wizard.player;
  p.reset(28, 28);
  const d = { sim, wizard, run: { biomeId: 'CORROSIVE' } };
  feedback.stepDungeonFeedback(d, 0);
  const q = x => feedback.dungeonFeedback(d)[x];
  assert.equal(q('hazard'), undefined);
  sim.atmosphere.oxygen.fill(.19);
  feedback.stepDungeonFeedback(d, 0);
  assert.equal(q('hazard'), 'air');
  assert.equal(q('hurt'), undefined);
  p.hurt(3, '酸雾缺氧');
  feedback.stepDungeonFeedback(d, 0);
  assert.match(q('hurt').label, /酸雾缺氧 −3 生命/);
  assert.equal(q('hurt').tone, 'air');
  sim.atmosphere.oxygen.fill(1);
  p.stains.corroded = 30;
  assert.equal(feedback.localHazard(d), 'acid');
  p.stains.corroded = 0;
  p.stains.burning = 20;
  assert.equal(feedback.localHazard(d), 'heat');
  p.stains.burning = 0;
  const air = sim.airflow, i = (31 >> 2) + (34 >> 2) * air.width;
  air.pulse[i] = 2;
  assert.equal(feedback.localHazard(d), 'pressure');
  assert.equal(p.hp, 97);
});
