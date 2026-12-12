const test = require('node:test');
const assert = require('node:assert/strict');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const M = require('../.test-build/core/materials');
const { Player } = require('../.test-build/gameplay/Player');
const { Enemies } = require('../.test-build/gameplay/Enemies');
const { advanceBolts } = require('../.test-build/gameplay/EnemyBolts');
const { ecology } = require('../.test-build/gameplay/EnemyEcology');
const view = { x: 0, y: 0, width: 160, height: 100 };
function scene(kind) {
  const s = new SimulationEngine(160, 100), p = new Player(), enemies = new Enemies();
  for (let x = 0; x < 160; x++) s.world.set(x, 80, M.STONE);
  p.reset(90, 67);
  enemies.reset([{ kind, x: 40, y: 80 - ({ STONE_TURRET: 12, POWDER_BEETLE: 6, FIRE_WISP: 7,
    MIST_DAMPENER: 8 }[kind]) }]);
  return { s, p, enemies, enemy: enemies.targets[0] };
}
test('offscreen shooters cannot accumulate windup; acid strips turret armor and shortens repeated cues', () => {
  const { s, p, enemies, enemy } = scene('STONE_TURRET');
  enemy.timer = 0;
  const warnings = [];
  enemies.onWarning = k => warnings.push(k);
  for (let i = 0; i < 90; i++) enemies.step(s, p, { ...view, x: 60 });
  assert.equal(enemy.charge, 0);
  assert.equal(warnings.length, 0);
  enemy.hurt(1, '腐蚀');
  const hp = enemy.hp;
  enemy.hurt(4, 'SPARK_BOLT');
  assert.equal(enemy.hp, hp - 4);
  for (let i = 0; i < 29; i++) enemies.step(s, p, view);
  assert.deepEqual(warnings, ['aim']);
  assert.equal(enemy.charge, 29);
  enemies.step(s, p, view);
  assert.equal(enemy.charge, 0);
  assert.equal(enemy.timer, 8);
});
test('water immediately disarms a lit beetle; low oxygen extinguishes the wisp', () => {
  const { s, p, enemies, enemy } = scene('POWDER_BEETLE');
  enemies.step(s, p);
  assert.equal(enemy.fuse, 149);
  s.world.set(Math.ceil(enemy.x + 3), Math.ceil(enemy.y + 3), M.WATER);
  enemies.step(s, p);
  assert.equal(enemy.fuse, -1);
  const a = scene('FIRE_WISP');
  a.s.atmosphere.oxygen.fill(0.15);
  for (let i = 0; i < 60; i++) a.enemies.step(a.s, a.p);
  assert.equal(a.enemies.envKills, 1);
});
test('mist suppressor broadcasts its warning before putting real water on a burning target', () => {
  const { s, p, enemies, enemy } = scene('MIST_DAMPENER');
  const cues = [];
  enemies.onWarning = k => cues.push(k);
  enemy.timer = 0;
  for (let i = 0; i < 35; i++) enemies.step(s, p, view);
  assert.deepEqual(cues, ['mist']);
  assert.equal(s.world.mat.includes(M.WATER), false);
  enemies.step(s, p, view);
  assert.ok(s.world.mat.includes(M.WATER));
  p.stains.burning = 80;
  for (let i = 0; i < 16; i++) p.stains.step(s, p.x, p.y, p.width, p.height, false, false);
  assert.equal(p.stains.burning, 0);
});
test('foundry plumes bend a live fireball; frozen vault drains heat and flooded halls boost conduction', () => {
  const { s, p } = scene('STONE_TURRET');
  s.airflow.step();
  for (let t = 0; t < 64; t++) ecology(s, p, 'FOUNDRY', t, view);
  const b = { x: 12, y: 20, vx: 1, vy: 0, fire: true, life: 30 };
  advanceBolts(s, p, [b], 1);
  assert.ok(b.vy < 0);
  assert.equal(s.thermal.enhancedMetal, true);
  const t = s.world.temp[10 * 160 + 10];
  for (let i = 0; i < 64; i++) ecology(s, p, 'FROZEN_VAULT', i, view);
  assert.ok(s.world.temp[10 * 160 + 10] < t);
  ecology(s, p, 'FLOODED', 0, view);
  assert.ok(s.chemistry.humidConductors && p.stains.wet > 0);
  ecology(s, p, 'CRYSTAL_HALL', 0, view);
  assert.ok(s.world.crystalOptics && !s.chemistry.humidConductors);
});
test('foundry metal transfers additional heat across metal bonds; acidic mist consumes local oxygen', () => {
  function rod(biome) {
    const { s, p } = scene('STONE_TURRET');
    for (let x = 36; x <= 43; x++) for (let y = 33; y <= 39; y++) {
      s.world.set(x, y, M.METAL);
      if (x <= 38) s.world.temp[y * 160 + x] = 200;
    }
    s.thermal.active.rect(36, 33, 43, 39);
    ecology(s, p, biome, 0, view);
    s.thermal.step(0, 0, 159, 99);
    return s.world.temp[36 * 160 + 39] + s.world.tempFraction[36 * 160 + 39];
  }
  assert.ok(rod('FOUNDRY') > rod('MINES'));
  const { s, p } = scene('STONE_TURRET');
  s.world.set(88, 64, M.ACID);
  for (let t = 0; t < 256; t++) ecology(s, p, 'CORROSIVE', t, view);
  assert.ok(s.atmosphere.oxygenAt(88, 60) < 0.3);
  assert.equal(s.atmosphere.oxygenAt(24, 60), 1);
});
