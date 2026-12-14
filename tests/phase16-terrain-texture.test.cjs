const assert = require('node:assert/strict');
const { test } = require('node:test');
const { GridWorld } = require('../.test-build/core/GridWorld');
const M = require('../.test-build/core/materials');
const { LightField } = require('../.test-build/render/LightField');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { terrainAlbedo } = require('../.test-build/render/TerrainAlbedo');
const { setTerrainStyle, terrainStyle, terrainMotif } = require('../.test-build/render/TerrainTexture');

test('all existing material texture lanes are deterministic and preserve field metadata', () => {
  const w = new GridWorld(128, 128);
  for (const m of M.properties)
    for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++)
      w.set(m.id % 8 * 16 + i, (m.id >> 3) * 16 + j, m.id);
  const state = [w.mat.slice(), w.lightMetaRGBA.slice(), w.colorRGBA.slice(), w.temp.slice()];
  const all = (style) => Uint32Array.from(w.mat, (_, i) => terrainAlbedo(w, i, i % 128, i >> 7, style));
  const base = all();
  setTerrainStyle(w, 'MINES', 'sized-world', false);
  const style = terrainStyle(w), image = all(style);
  assert.deepEqual(image, all(style));
  for (const m of M.properties) {
    if (m.id === M.AIR) continue;
    let changed = 0;
    const x = m.id % 8 * 16, y = (m.id >> 3) * 16;
    for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++)
      if (base[(y + j) * 128 + x + i] !== image[(y + j) * 128 + x + i]) changed++;
    assert.ok(changed > 8, m.nameZh + ': ' + changed);
  }
  assert.deepEqual([w.mat,w.lightMetaRGBA,w.colorRGBA,w.temp], state);
});
test('eight grayscale-safe motif silhouettes are distinct and visible without changing light opacity', () => {
  const mats = [M.WATER, M.OIL, M.ACID, M.LAVA, M.MAGNET, M.VOLTAGE_SRC, M.MERCURY, M.CRYO_GEL];
  const unique = new Set(mats.map(m =>
    Array.from({ length: 256 }, (_, i) => Number(terrainMotif(m, i & 15, i >> 4))).join('')));
  assert.equal(unique.size, mats.length);
  const sim = new SimulationEngine(96, 80), w = sim.world, field = new LightField(w, sim.particles);
  field.resize(96, 80);
  for (let x = 4; x < 92; x++) for (let y = 21; y < 35; y++) w.set(x, y, mats[(x / 12) | 0]);
  setTerrainStyle(w, 'FLOODED', 'audit', false);
  field.refresh();
  const albedo = field.albedo.slice(), meta = field.meta.slice();
  setTerrainStyle(w, 'FLOODED', 'audit', true);
  field.refresh();
  assert.notDeepEqual(field.albedo, albedo);
  assert.deepEqual(field.meta, meta);
});
test('six palette relief codes remain distinct on a shared geometric edge', () => {
  const sim = new SimulationEngine(64, 64), w = sim.world;
  for (let x = 1; x < 63; x++) w.set(x, 24, M.STONE);
  const sample = [];
  for (const biome of ['MINES', 'FLOODED', 'CORROSIVE', 'FOUNDRY', 'FROZEN_VAULT', 'CRYSTAL_HALL']) {
    setTerrainStyle(w, biome, 'static-edge', false);
    const style = terrainStyle(w);
    const row = Array.from({ length: 62 }, (_, k) => terrainAlbedo(w, 24 * w.width + k + 1, k + 1, 24, style));
    sample.push(row.join(':'));
  }
  assert.equal(new Set(sample).size, 6);
  assert.equal(w.mat.filter(v => v === M.STONE).length, 62);
});
test('glyphs show actual hit delta and environmental multiplier from live events without changing simulation', () => {
  const { Enemy } = require('../.test-build/gameplay/EnemyBody');
  const { bindBattleActor, drawBattleMarks, markEnvironmentalKill } = require('../.test-build/gameplay/BattleMarks');
  const sim = new SimulationEngine(48, 48), e = new Enemy('OIL_SLIME', 16, 19);
  const samples = [];
  const { attachLettering } = require('../.test-build/ui/WorldLettering');
  const canvas = {};
  attachLettering(canvas, (text, x, y, kind, ink, alpha) => samples.push({text, x, y, kind, ink, alpha}));
  bindBattleActor(sim, e);
  e.hurt(12, 'SPARK_BOLT');
  assert.equal(e.hp, 13);
  markEnvironmentalKill(sim, 30, 24, 3);
  drawBattleMarks(sim, canvas);
  assert.ok(samples.some(a => a.ink === '#fff8e8' && a.kind === 'damage' && a.text === '12'));
  assert.ok(samples.some(a => a.ink === '#ffe398' && a.kind === 'critical' && a.text === '×3'));
  assert.ok(samples.every(a => Number.isFinite(a.x) && Number.isFinite(a.y) && a.alpha === 1));
  const n = samples.length;
  sim.ticks += 40;
  drawBattleMarks(sim, canvas);
  assert.equal(samples.length, n);
  assert.ok(sim.world.mat.every(m => m === M.AIR));
});
