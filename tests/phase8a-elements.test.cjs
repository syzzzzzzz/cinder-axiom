const { test } = require('node:test');
const assert = require('node:assert/strict');
const M = require('../.test-build/core/materials');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { Enemy } = require('../.test-build/gameplay/EnemyBody');
const { moveEnemy } = require('../.test-build/gameplay/EnemyTerrain');

const N = 80;
const at = (x, y) => y * N + x;
function lab() {
  const s = new SimulationEngine(N, N);
  s.dirty.curr.rect(0, 0, N - 1, N - 1);
  return s;
}
function paint(s, x0, y0, x1, y1, m, temp) {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    s.world.set(x, y, m);
    if (temp !== undefined) s.world.temp[at(x, y)] = temp;
  }
  s.dirty.curr.rect(x0, y0, x1, y1);
}
function ticks(s, n) { for (let i = 0; i < n; i++) s.step(); }
const count = (s, m) => s.world.mat.reduce((a, b) => a + (b === m), 0);
const peak = (a) => a.reduce((best, v) => Math.max(best, v), 0);

test('8A: six stable IDs, optical alpha and prism classification come from actual grid lanes', () => {
  const s = lab();
  const ids = [M.CRYO_GEL, M.THERMITE, M.STICKY_TAR, M.ETHER, M.MUD, M.PRISM_CRYSTAL];
  assert.deepEqual(ids, [20, 21, 22, 23, 24, 25]);
  ids.forEach((m, x) => s.world.set(x, 10, m));
  assert.deepEqual(ids.map((_, x) => s.world.lightMetaRGBA[at(x, 10)] >>> 24), [90, 255, 240, 45, 255, 75]);
  const lanes = [
    [M.materialDensity, [1.15, 4.2, 1.35, 0.71, 1.8, 9.99]],
    [M.thermalK, [0.65, 0.72, 0.12, 0.18, 0.35, 0.25]],
    [M.heatCapacity, [3.2, 1.4, 2.1, 1.6, 2.8, 2.2]],
  ];
  for (const [lane, values] of lanes) {
    ids.forEach((m, i) => assert.ok(Math.abs(lane[m] - values[i]) < 0.00001));
  }
  assert.ok(s.world.isRefractivePrism(5, 10));
  assert.equal(s.world.isRefractivePrism(4, 10), false);
});

test('8A: coolant turns water into a continuous ice bridge and quenches lava with a cold nitrogen impulse', () => {
  const s = lab();
  paint(s, 18, 43, 60, 45, M.STONE);
  paint(s, 18, 35, 18, 42, M.STONE);
  paint(s, 60, 35, 60, 42, M.STONE);
  paint(s, 19, 41, 59, 42, M.WATER);
  paint(s, 19, 38, 59, 40, M.CRYO_GEL);
  let longest = 0;
  for (let t = 0; t < 30; t++) {
    s.step();
    let run = 0;
    for (let x = 19; x < 60; x++) {
      run = s.world.mat[at(x, 41)] === M.ICE ? run + 1 : 0;
      longest = Math.max(longest, run);
    }
  }
  assert.ok(longest >= 8, 'an uninterrupted span, not isolated frozen dots: ' + longest);
  const q = lab();
  paint(q, 18, 43, 60, 45, M.STONE);
  paint(q, 22, 42, 56, 42, M.LAVA);
  paint(q, 22, 41, 56, 41, M.CRYO_GEL);
  q.step();
  assert.ok(count(q, M.OBSIDIAN) > 0 && count(q, M.COLD_NITROGEN) >= 2 && count(q,M.STEAM) === 0);
  ticks(q, 2);
  assert.ok(peak(q.airflow.pulse) > 0);
});

test('8A: contact applies timed brittle and tar; only fracture hits double; real displacement slows', () => {
  const s = lab(), e = new Enemy('MIST_DAMPENER', 20, 20);
  const sample = () => e.stains.step(s, e.x, e.y, e.width, e.height, false, false);
  paint(s, 20, 20, 20, 20, M.CRYO_GEL);
  sample();
  assert.equal(e.stains.brittleTicks, 270);
  for (const [kind, loss] of [['环境爆燃', 4], ['环境碎片', 4], ['环境落石', 4], ['环境断链', 4], ['火焰', 2]]) {
    const before = e.hp;
    e.hurt(2, kind);
    assert.equal(before - e.hp, loss, kind);
  }
  paint(s, 20, 20, 20, 20, M.STICKY_TAR);
  sample();
  assert.equal(e.stains.tarTicks, 210);
  paint(s, 20, 20, 20, 20, M.AIR);
  e.vx = 1;
  moveEnemy(s, e);
  assert.ok(Math.abs(e.x - 20.45) < 1e-6);
  for (let i = 0; i < 209; i++) sample();
  assert.equal(e.stains.tarTicks, 1);
  sample();
  assert.equal(e.stains.movementScale, 1);
  for (let i = 0; i < 58; i++) sample();
  assert.equal(e.stains.brittleTicks, 1);
  sample();
  assert.equal(e.stains.brittleTicks, 0);
  s.world.temp[at(21, 20)] = -41;
  sample();
  assert.equal(e.stains.brittleTicks, 270, 'cold contact without any gel');
  e.hurt(100, '环境碎片');
  assert.equal(e.brittleExecution, true);
});

test('8A: heated powder drills a real six-pixel stone floor; warm control cannot drill it', () => {
  function rig(temp) {
    const s = lab();
    s.thermal.setDiffusionEnabled(false);
    paint(s, 0, 44, N - 1, 49, M.STONE);
    paint(s, 24, 40, 55, 43, M.THERMITE, temp);
    return s;
  }
  const hot = rig(700), warm = rig(200);
  hot.step();
  warm.step();
  assert.ok(hot.world.flags.some((flags, i) => hot.world.mat[i] === M.THERMITE && (flags & M.BURNING)));
  assert.ok(!warm.world.flags.some((flags, i) => warm.world.mat[i] === M.THERMITE && (flags & M.BURNING)));
  ticks(hot, 149);
  ticks(warm, 149);
  assert.equal(count(warm, M.STONE), N * 6);
  assert.equal(warm.chemistry.elements.events.drilled, 0);
  assert.ok(hot.chemistry.elements.events.drilled >= 6);
  assert.ok(hot.world.mat.subarray(at(0, 50)).includes(M.THERMITE), 'initial powder reaches below the floor');
});

test('8A: tar resists wall-adjacent gravity and burning deposits atmospheric gas within 60 ticks', () => {
  const held = lab(), free = lab();
  paint(held, 30, 8, 30, 67, M.STONE);
  for (const s of [held, free]) {
    for (let y = 12; y <= 66; y += 6) paint(s, 31, y, 31, y, M.STICKY_TAR);
    s.step();
  }
  let resting = 0, falling = 0;
  for (let y = 12; y <= 66; y += 6) {
    resting += held.world.mat[at(31, y)] === M.STICKY_TAR;
    falling += free.world.mat[at(31, y)] === M.STICKY_TAR;
  }
  assert.ok(resting >= 7 && falling === 0, 'the wall, not a stacked column, supports tar');
  const h = lab();
  paint(h, 20, 43, 60, 45, M.STONE);
  paint(h, 24, 38, 55, 42, M.STICKY_TAR, 380);
  let gas = 0;
  for (let t = 0; t < 60; t++) { h.step(); gas = Math.max(gas, peak(h.atmosphere.fuelGas)); }
  assert.ok(h.chemistry.elements.events.tarGas > 0 && gas > 0.45, 'peak fuel: ' + gas);
});

test('8A: room-temperature ether supplies gas; a real warm spark flashes the charged region', () => {
  const s = lab();
  paint(s, 16, 44, 64, 46, M.STONE);
  paint(s, 16, 32, 16, 41, M.STONE);
  paint(s, 64, 32, 64, 41, M.STONE);
  paint(s, 17, 36, 63, 43, M.ETHER, 25);
  let target;
  for (let t = 0; t < 150 && !target; t++) {
    s.step();
    for (let y = 25; y < 46 && !target; y++) for (let x = 16; x < 65; x++) {
      if (s.atmosphere.fuelAt(x, y) > 0.35 && s.world.mat[at(x, y)] === M.AIR) {
        target = [x, y]; break;
      }
    }
  }
  assert.ok(s.chemistry.elements.events.evaporated > 0 && target, 'evaporation must produce the charge');
  const [x, y] = target;
  const before = s.atmosphere.fuelAt(x, y);
  assert.equal(s.chemistry.elements.events.flashed, 0);
  paint(s, x, y, x, y, M.SPARK, 150);
  ticks(s, 2);
  assert.ok(s.chemistry.elements.events.flashed > 0 && s.atmosphere.fuelAt(x, y) < before);
  assert.ok(count(s, M.FIRE) > 0);
});

test('8A: a heated mud bed hardens only after sustained exposure and stays put without support', () => {
  const s = lab();
  s.thermal.setDiffusionEnabled(false);
  paint(s, 0, 45, N - 1, 46, M.METAL);
  paint(s, 0, 44, N - 1, 44, M.MUD, 480);
  ticks(s, 11);
  assert.equal(count(s, M.CERAMIC), 0);
  ticks(s, 9);
  assert.equal(s.world.mat[at(40, 44)], M.CERAMIC);
  paint(s, 0, 45, N - 1, 46, M.AIR);
  ticks(s, 15);
  assert.equal(s.world.mat[at(40, 44)], M.CERAMIC);
  assert.ok(s.world.flags[at(40, 44)] & M.BAKED_MUD);
  paint(s, 48, 43, 52, 44, M.STONE);
  s.explosions.triggerExplosion(44, 44, 12, 0.95);
  assert.notEqual(s.world.mat[at(40, 44)], M.CERAMIC, 'a modest blast crumbles the baked wall');
  assert.equal(s.world.mat[at(48, 44)], M.STONE, 'natural stone at equal distance survives');
});

test('8A: submerged prism retains every pixel during 120 simulation steps', () => {
  const s = lab();
  paint(s, 20, 30, 60, 55, M.PRISM_CRYSTAL);
  paint(s, 23, 30, 57, 52, M.ACID);
  paint(s, 35, 35, 45, 47, M.PRISM_CRYSTAL);
  const before = count(s, M.PRISM_CRYSTAL);
  ticks(s, 120);
  assert.equal(count(s, M.PRISM_CRYSTAL), before);
  assert.ok(count(s, M.ACID) > 0);
});
