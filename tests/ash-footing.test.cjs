const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../.test-build/core/materials');
const { FOUNDATION } = require('../.test-build/core/TerrainHardness');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { Player, pixelAABBBlocked, registerOneWayPlatforms } = require('../.test-build/gameplay/Player');
const { TouchState } = require('../.test-build/input/TouchState');

function corridor(dir, diagonal = true) {
  const sim = new SimulationEngine(144, 80), w = sim.world, p = new Player();
  const firstX = dir > 0 ? 36.5 : 100.5;
  const stick = new TouchState();
  stick.start('stick', 17, 40, 40);
  stick.move(17, 40 + dir * (diagonal ? 19 : 40), diagonal ? 64 : 40, 30, .1);
  assert.equal(stick.down, diagonal);
  const input = { touchAxis: stick.axis, dive: stick.down, left: false, right: false, thrust: false };
  function put(x, y, m) {
    w.set(x, y, m);
    sim.dirty.paint(x, y);
  }
  for (let x = 0; x < w.width; x++) put(x, 60, M.CERAMIC);
  p.reset(firstX, 48);
  function run(count, simulate, deposit) {
    for (let t = 0; t < count; t++) {
      if (simulate) sim.step();
      const before = p.x;
      p.step(sim, input);
      deposit?.(t);
      assert.equal(p.recoverFromTerrain(sim), false, 'ejection on tick ' + t);
      assert.equal(pixelAABBBlocked(sim, p.x, p.y, p.width, p.height), false);
      assert.ok(p.vx * dir > 0 && (p.x - before) * dir > 0, 'stopped on tick ' + t);
    }
    assert.equal(mass(M.CERAMIC), w.width);
    return (p.x - firstX) * dir;
  }
  function mass(m) {
    const q = sim.particles;
    let n = w.mat.filter(id => id === m).length;
    for (let k = 0; k < q.count; k++) if (q.mat[q.active[k]] === m) n++;
    return n;
  }
  return { p, w, sim, input, put, run, mass };
}

test('stick-down diagonal on settled death residue stays mobile in both directions with live solver', () => {
  for (const dir of [1, -1]) {
    const { put, mass, run } = corridor(dir);
    for (let x = 58; x < 86; x++)
      for (let j = 0; j < 4; j++) put(x, 59 - j, (j + x) % 3 === 2 ? M.ASH : M.ROCK);
    const before = [mass(M.ROCK), mass(M.ASH)];
    assert.ok(run(58, true) > 60);
    assert.deepEqual([mass(M.ROCK), mass(M.ASH)], before);
  }
});

test('a six-pixel stone step with four pixels of mixed dust still costs six, even with a full pool', () => {
  for (const dir of [1, -1]) for (const budget of [0, 2, 256]) {
    const { put, sim, mass, run, p } = corridor(dir, false);
    for (let x = 58; x < 86; x++) {
      for (let j = 0; j < 6; j++) put(x, 59 - j, M.STONE);
      for (let j = 0; j < 4; j++) put(x, 53 - j, j % 2 ? M.ROCK : M.ASH);
    }
    sim.particles.setBudget(budget);
    assert.ok(run(23, false) > 26);
    assert.equal(p.y, 42);
    assert.equal(mass(M.STONE), 6 * 28);
    assert.equal(mass(M.ROCK), 56);
    assert.equal(mass(M.ASH), 56);
  }
});

test('the solver may stack a few hard grains high on passable ash without forming an invisible wall', () => {
  for (const dir of [1, -1]) {
    const { put, run, mass, p } = corridor(dir, false);
    for (let x = 58; x < 86; x++) {
      for (let j = 0; j < 7; j++) put(x, 59 - j, M.ASH);
      put(x, 52, M.ROCK);
    }
    assert.ok(run(36, false) > 45);
    assert.equal(p.y, 48);
    assert.equal(mass(M.ASH), 7 * 28);
    assert.equal(mass(M.ROCK), 28);
  }
});

test('fresh late debris does not repeatedly reset player position; temperature follows the packet', () => {
  for (const dir of [1, -1]) {
    const { put, w, p, run, mass } = corridor(dir, false);
    let dropped = 0;
    const travel = run(40, true, t => {
      if (t % 3) return;
      const toe = Math.floor(dir > 0 ? p.x + p.width - 1e-6 : p.x);
      assert.equal(w.mat[57 * w.width + toe], M.AIR);
      put(toe, 58, M.ASH);
      put(toe, 57, M.ROCK);
      w.temp[57 * w.width + toe] = 73;
      dropped++;
    });
    assert.ok(travel > 55);
    assert.equal(mass(M.ASH), dropped);
    assert.equal(mass(M.ROCK), dropped);
    assert.ok(w.mat.some((m, k) => m === M.ROCK && w.temp[k] === 73));
  }
});

test('diagonal down still crosses only authored wood, never boosts off it or clears a locked step', () => {
  for (const dir of [1, -1]) {
    const { w, p, sim, input, put } = corridor(dir);
    for (let x = 0; x < w.width; x++) put(x, 44, M.WOOD);
    registerOneWayPlatforms(w, [{ x: 0, y: 44, width: w.width, height: 1 }]);
    p.reset(p.x, 32);
    const col = dir > 0 ? 68 : 74;
    for (let j = 0; j < 6; j++) put(col, 59 - j, M.STONE);
    put(col, 53, M.ROCK);
    const grain = 53 * w.width + col;
    w.flags[grain] |= FOUNDATION;
    const before = w.mat.slice();
    for (let n = 0; n < 48; n++) p.step(sim, input);
    assert.ok(dir > 0 ? p.x + p.width <= col : p.x >= col + 1);
    assert.equal(p.y, 48);
    assert.equal(p.vx, 0);
    assert.deepEqual(w.mat, before);
    assert.ok(w.flags[grain] & FOUNDATION);
  }
});
