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
const { clearEncounter, wayfinderTarget } = require('../.test-build/gameplay/EncounterTrail');

test('AUDIT-PLAIN Corrosive opener contains real reachable gold and two protected nonelite encounters', () => {
  const dungeon = new DungeonLab(new SimulationEngine(480, 270), new WizardLab(), generateMacroTower);
  dungeon.start('AUDIT-PLAIN', { large: true, biomeId: 'CORROSIVE' });
  const d = dungeon.tower, p = dungeon.wizard.player;
  assert.equal(d.validation.valid, true);
  assert.equal(validateDungeonMap(dungeon.sim.world, d).valid, true);
  const cache = d.chests.find(q => Math.hypot(q.x - p.x - 3, q.y - p.y - 6) < 44);
  assert.ok(cache, 'the starter cache is on the apron even when optional chests are appended');
  const opening = d.enemies.filter(e => e.encounter === 0);
  assert.equal(opening.length, 3);
  assert.equal(opening[0].kind, 'OIL_SLIME');
  const pair = opening.slice(1).map(e => {
    const [w, h] = enemyStats[e.kind];
    const distance = Math.hypot(e.x + w / 2 - p.x, e.y + h / 2 - p.y);
    assert.ok(distance > 96 && distance <= 310 && !e.elite, JSON.stringify(e));
    return e.kind;
  });
  assert.deepEqual(pair, ['GAS_STALKER', 'ACID_CARRIER']);
  assert.ok(dungeon.ambient >= .31);
  const trail = d.fixtures.filter(q => q.kind === 'waylight');
  assert.ok(trail.length >= 8 && trail.some(q => q.altar));
  assert.ok(trail.some(q => Math.hypot(q.x-d.exit.x, q.y-d.exit.y) < 48));
  assert.equal(wayfinderTarget(dungeon).kind, 'camp');
  const packs = d.encounters.map((site, i) => dungeon.enemies.audioTargets.filter(e => e.encounter === i));
  const original=d.encounters.filter(q=>!q.supplemental);
  assert.ok(original.length>=3&&original.length<=4);
  assert.equal(packs[0].length,3);assert.equal(packs[1].length,3);
  for (const [i, members] of packs.entries()) {
    const site = d.encounters[i];
    assert.ok(site.supplemental?members.length>=1&&members.length<=5:members.length>=3&&members.length<=5);
    assert.ok(members.every(e=>Math.hypot(e.x-site.x,e.y-site.y)<70&&e.onWatch));
    if(!site.supplemental)assert.ok(d.entities.some(e=>e.kind==='K'&&Math.hypot(e.x-site.x,e.y-site.y)<=52));
  }
  assert.ok(Math.abs(d.encounters[0].x-p.x) >= 80 && Math.abs(d.encounters[0].x-p.x) <= 140);
  // Open via the real interaction after entering the legal apron; no direct gold credit.
  p.x = cache.x - 3;
  p.y = cache.y - 8;
  assert.equal(dungeon.enter(), true);
  assert.equal(dungeon.run.gold, 10);
  assert.match(feedback.dungeonFeedback(dungeon).gold.label, /\+10 金币/);
  const first = packs[0];
  for (const e of first.slice(0, -1)) {
    e.hp = 0;
    assert.equal(clearEncounter(dungeon, e), undefined);
  }
  const last = first.at(-1);
  last.hp = 0;
  const cleared = clearEncounter(dungeon, last);
  assert.equal(cleared, d.encounters[0]);
  assert.equal(clearEncounter(dungeon, last), undefined, 'no duplicate award on a simultaneous kill');
  const next = wayfinderTarget(dungeon), f = cleared.flare;
  assert.equal(next.kind, 'workshop');
  assert.equal(next.x, d.encounters[0].x + 20);
  dungeon.run.workshopVisited = true;
  assert.ok(f.vx*(next.x-f.x)+f.vy*(next.y-f.y) > 0);
  dungeon.gear.items.push({ x: p.x+16, y: p.y, beacon: true });
  assert.equal(wayfinderTarget(dungeon).kind, 'loot');
  dungeon.gear.items.pop();
  for (const e of packs.flat()) e.hp = 0;
  assert.ok(d.coreCache, 'the real landmark reward is a mainline destination');
  const core = wayfinderTarget(dungeon);
  assert.deepEqual(core, {kind:'loot',...d.coreCache});
  p.reset(d.coreCache.x-3,d.coreCache.y-6);
  const coreIndex = d.chests.indexOf(d.coreCache);
  assert.equal(dungeon.chestNearby, coreIndex);
  assert.equal(dungeon.enter(), true);
  assert.equal(dungeon.chestOpened(coreIndex), true);
  assert.equal(wayfinderTarget(dungeon, false).kind, 'exit', 'side-room sentries never hijack the route');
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

test('validated routes stock gated packs on every biome without changing terrain or blocking the lane', () => {
  const { BIOME_IDS } = require('../.test-build/gameplay/Biomes');
  const sim = new SimulationEngine(960, 176), w = sim.world;
  for (let x = 2; x < 958; x++) w.set(x, 108, M.STONE);
  const poses = Array.from({ length: 54 }, (_, i) => ({ x: 56 + i * 16, y: 108 }));
  const before = w.mat.slice();
  for (const biomeId of BIOME_IDS) {
    const layout = { spawn: { x: 56, y: 96 }, exit: { x: 896, y: 92, width: 16, height: 16 },
      depth: 1, biomeId, grammar: {}, chests: [], enemies: [], fixtures: [], entities: [] };
    assert.equal(stockFirstDepth(w, layout, poses, poses), true, biomeId);
    assert.deepEqual(w.mat, before);
    assert.equal(layout.chests.length, 1);
    assert.equal(layout.encounters.length, 4);
    assert.equal(layout.entities.filter(q => q.kind === 'K').length, 4);
    assert.equal(layout.fixtures.filter(q => q.altar).length, 1);
    for (const [index, site] of layout.encounters.entries()) {
      const guards = layout.enemies.filter(q => q.encounter === index);
      assert.equal(guards.length, 3);
      assert.equal(guards.filter(e => e.elite).length, Number(index === 2));
      assert.ok(guards.every(e => e.y + enemyStats[e.kind][1] + (e.elite ? 2 : 0) === site.y + 6));
    }
  }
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

test('starter patrol waits past the practice barrel but responds immediately to a real hit',()=>{
  const {Enemy}=require('../.test-build/gameplay/EnemyBody');
  const scout=()=>Enemy.atSpawn({kind:'ACID_CARRIER',x:232,y:196,encounter:0},1,1);
  const waiting=scout();
  assert.equal(waiting.engage(true,70),false);assert.equal(waiting.onWatch,true);
  assert.equal(waiting.engage(true,55),true);assert.equal(waiting.onWatch,false);
  const hit=scout();hit.lastPlayerHitTick=1;
  assert.equal(hit.engage(true,110),true);assert.equal(hit.onWatch,false);
});
