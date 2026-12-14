const test = require('node:test');
const assert = require('node:assert/strict');
const root = process.env.MININOITA_TEST_BUILD || '../.test-build';
const { SimulationEngine } = require(root + '/core/SimulationEngine');
const { GameStructures } = require(root + '/game/GameStructures');
const { DETACHED } = require(root + '/core/Acid');
const M = require(root + '/core/materials');

function scene(height = 108) {
  const s = new SimulationEngine(128, height), g = new GameStructures(s);
  g.bind(true);
  s.line(0, height-2, 127, height-2, 1, M.STONE);
  function tick(n) {
    while (n-- > 0) { s.step(); g.step(); }
  }
  return { s, w: s.world, r: g.bodies, tick };
}

function basin() {
  const f = scene(), { s, tick } = f;
  s.line(40, 24, 40, 54, 3, M.GLASS);
  s.line(40, 54, 80, 54, 3, M.GLASS);
  s.line(80, 54, 80, 24, 3, M.GLASS);
  s.line(47, 40, 74, 40, 2, M.CARBON_BLACK);
  tick(30);
  return f;
}
function count(w, m) { return w.mat.reduce((n, v) => n + (v === m), 0); }

test('QA 008 | a rim blast releases the vessel, not its carbon through the intact moving floor', () => {
  const { s, w, r, tick } = basin();
  const glass = count(w, M.GLASS), carbon = count(w, M.CARBON_BLACK);
  s.brush(32, 24, 1, M.GUNPOWDER);
  s.brush(32, 24, 1, M.FIRE);
  let moving = 0;
  for (let t = 0; t < 140; t++) {
    tick(1);
    if (!r.count) continue;
    const b = r.bodies[0];
    if (b.y > 65 && Math.abs(b.angle) > .02) moving++;
    for (let i = 0; i < w.size; i++) if (w.mat[i] === M.CARBON_BLACK) {
      const dx = i % w.width + .5 - b.x, dy = Math.floor(i / w.width) + .5 - b.y;
      assert.ok(b.originY - b.sin*dx + b.cos*dy < 51, 'carbon crossed the inner floor of the falling bowl');
    }
  }
  assert.ok(moving > 0 && r.settled === 1);
  assert.equal(count(w, M.CARBON_BLACK), carbon);
  assert.equal(count(w, M.GLASS), glass);
  assert.equal(s.particles.count, 0);
  for (let i = 0; i < w.size; i++) if (w.mat[i] === M.CARBON_BLACK) {
    assert.ok(i >= w.width*80, 'the loaded bowl must fall, not hang from its cargo');
    let j = i + w.width;
    while (j < w.size && w.mat[j] !== M.GLASS) j += w.width;
    assert.ok(j < w.size && !(w.flags[j] & DETACHED), 'intact floor must lie below the grain');
  }
});

test('QA 008 control | a real breach through the base lets carbon reach the catch floor', () => {
  const { s, w, tick } = basin();
  s.explodeFromSpell(60, 54, 14, 1.35);
  tick(150);
  assert.equal(count(w, M.CARBON_BLACK), 148);
  assert.equal(count(w, M.GLASS), 719);
  assert.ok(w.mat.slice(104*w.width, 105*w.width).includes(M.CARBON_BLACK));
});

test('QA 009 | adjacent jagged split bodies fall; uncut scenery remains anchored, no glass deleted', () => {
  const { s, w, r, tick } = scene(160);
  s.line(36, 33, 95, 33, 3, M.GLASS);
  s.line(5, 16, 15, 16, 2, M.GLASS);
  const total = count(w, M.GLASS);
  for (const x of [65, 90, 38]) { s.explodeFromSpell(x, 39, 14, 1.35); tick(10); }
  assert.ok(r.count >= 2);
  tick(150);
  assert.equal(r.count, 0);
  assert.equal(s.particles.count, 0);
  assert.equal(count(w, M.GLASS), total);
  assert.equal(w.mat[16*w.width + 8], M.GLASS);
  for (let i = 0; i < 125*w.width; i++) if (w.mat[i] === M.GLASS) assert.ok(i % w.width <= 17);
});

test('QA 009 | expiring a ballistic glass pixel in open air leaves a falling grain, not a new anchor', () => {
  const { s, w, tick } = scene();
  w.set(50, 20, M.GLASS);
  assert.ok(s.particles.lift(20*w.width + 50, 0, 0));
  s.particles.life[s.particles.active[0]] = 1;
  tick(100);
  assert.equal(w.mat[104*w.width+50], M.GLASS);
  assert.equal(count(w, M.GLASS), 1);
});
