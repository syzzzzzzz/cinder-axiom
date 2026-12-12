const { test } = require('node:test');
const assert = require('node:assert/strict');
const M = require('../.test-build/core/materials');
const { GridWorld } = require('../.test-build/core/GridWorld');
const { resistsAcid } = require('../.test-build/core/Acid');
const { resistsMotion } = require('../.test-build/core/ViscousMotion');

test('six appended elements preserve legacy IDs and cover all coefficient lanes', () => {
  assert.equal(M.CRYSTAL, 19);
  const ids = [M.CRYO_GEL, M.THERMITE, M.STICKY_TAR, M.ETHER, M.MUD, M.PRISM_CRYSTAL];
  assert.deepEqual(ids, [20, 21, 22, 23, 24, 25]);
  for (const lane of [M.phase, M.ignition, M.tags, M.thermalConductivity, M.heatCapacity, M.fuel, M.density]) {
    assert.equal(lane.length, M.MATERIAL_COUNT);
  }
  assert.deepEqual(ids.map(m => M.density[m]), [1.15, 4.2, 1.35, 0.71, 1.8, 9.99]);
  assert.deepEqual(ids.map(m => M.meta(m) >>> 24), [90, 255, 240, 45, 255, 75]);
  assert.ok(ids.every(m => M.tags[m]));
  assert.ok(resistsAcid(M.PRISM_CRYSTAL));
});

test('adhesion requires actual neighboring geometry and prism query rejects out of bounds', () => {
  const w = new GridWorld(4, 4);
  w.set(1, 1, M.STICKY_TAR);
  const held = () => [0, 1, 2, 3].filter(t => resistsMotion(w, 1, 1, 5, t)).length;
  assert.equal(held(), 0);
  w.set(1, 0, M.PRISM_CRYSTAL);
  assert.equal(held(), 3);
  assert.equal(w.isRefractivePrism(1, 0.7), true);
  assert.equal(w.isRefractivePrism(5, -1), false);
  w.burn[5] = 420;
  w.swap(5, 6);
  assert.equal(w.burn[6], 420);
});

test('liquid viscosity determines measured lateral reach on a level shelf', () => {
  const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
  const reach = m => {
    const s = new SimulationEngine(32, 16), w = s.world;
    for (let x = 0; x < w.width; x++) w.set(x, 8, M.STONE);
    w.set(10, 7, m);
    s.cell(10, 7, 1);
    return Math.abs(w.mat.indexOf(m) % w.width - 10);
  };
  const ids = [M.ETHER, M.WATER, M.OIL, M.ACID, M.LAVA];
  assert.deepEqual(ids.map(reach), [6, 5, 4, 3, 1]);
  for (let j = 1; j < ids.length; j++) assert.ok(M.properties[ids[j]].viscosity > M.properties[ids[j-1]].viscosity);
  assert.ok(M.properties[M.MUD].viscosity > M.properties[M.SAND].viscosity);
});

test('fracture transfers different impulses to brittle shards but never lifts bedrock', () => {
  const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
  const shard = m => {
    const s = new SimulationEngine(32, 16), w = s.world;
    s.explosions.setSeed(651);
    w.set(8, 8, m);
    const n = s.explosions.shatter(8, 8, 4), p = s.particles.active[0];
    return n ? Math.hypot(s.particles.vx[p], s.particles.vy[p] + 1) : 0;
  };
  assert.ok(shard(M.GLASS) > shard(M.ICE));
  assert.ok(shard(M.ICE) > shard(M.CRYSTAL));
  assert.ok(shard(M.CRYSTAL) > 0);
  assert.equal(shard(M.METAL), 0);
  const s = new SimulationEngine(32, 16);
  s.world.set(0, 8, M.GLASS);
  s.world.lockOuterShell(1, 1);
  assert.equal(s.explosions.shatter(0, 8, 4), 0);
  assert.equal(s.world.mat[8 * 32], M.GLASS);
});

test('physical index and WebGL optical class are distinct; both shader passes decode the recorded class', () => {
  const fs = require('node:fs'), path = require('node:path');
  const code = file => fs.readFileSync(path.resolve(__dirname, '../src/render/shaders', file), 'utf8');
  const parse = (text, factor) => new Map([...text.matchAll(/a==(\d+)\?([\d.]+)/g)]
    .map(m => [Number(m[1]), Number(m[2]) / factor]));
  const passes = [parse(code('rc_normal.frag'), 100), parse(code('optical_fluence.vert'), 1)];
  for (const m of M.properties) for (const lookup of passes) {
    assert.equal(m.opticalShaderIndex, lookup.get(M.meta(m.id) >>> 24) ?? 1, m.symbol);
  }
  assert.equal(M.properties[M.GLASS].opticalShaderIndex, 1.55);
  assert.notEqual(M.properties[M.OIL].refractiveIndex, M.properties[M.OIL].opticalShaderIndex);
});
