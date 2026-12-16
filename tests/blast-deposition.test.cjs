const assert = require('node:assert/strict');
const test = require('node:test');
const root = process.env.MININOITA_TEST_BUILD || '../.test-build';
const { SimulationEngine } = require(root + '/core/SimulationEngine');
const { GameStructures } = require(root + '/game/GameStructures');
const { DETACHED } = require(root + '/core/Acid');
const M = require(root + '/core/materials');

function bridge(wet) {
  const s = new SimulationEngine(96, 128), w = s.world, g = new GameStructures(s);
  g.bind(true);
  const rect = (x, y, width, height, m) => {
    for (let a = y; a < y + height; a++) for (let b = x; b < x + width; b++) w.set(b, a, m);
  };
  rect(0, 126, 96, 2, M.STONE);
  if (wet) rect(0, 71, 96, 55, M.WATER);
  // The hanging beam is four-connected to the floor through a glass hanger and a solid frame.
  rect(34, 24, 28, 1, M.STONE);
  rect(46, 15, 2, 9, M.GLASS);
  rect(46, 4, 1, 11, M.METAL);
  rect(6, 3, 42, 1, M.METAL);
  rect(6, 4, 1, 122, M.METAL);
  rect(44, 78, 2, 48, M.METAL);
  const count = m => w.mat.reduce((n, v) => n + Number(v === m), 0);
  return { s, g, w, count };
}

// Independent oracle: flood up from the bed, not from the pre-raster rigid contour.
function stranded(w, includeGrains = false) {
  const seen = new Set(), q = [], W = w.width;
  function add(i) {
    if (i < 0 || i >= w.size || seen.has(i) || !M.properties[w.mat[i]].loadBearing) return;
    if (!includeGrains && (w.flags[i] & DETACHED)) return;
    seen.add(i); q.push(i);
  }
  for (let i = w.size - W; i < w.size; i++) add(i);
  for (let j = 0; j < q.length; j++) {
    const i = q[j];
    if (i % W) add(i - 1);
    if (i % W < W - 1) add(i + 1);
    add(i - W); add(i + W);
  }
  let count = 0;
  for (let i = 0; i < w.size; i++) {
    if (w.mat[i] === M.STONE && (includeGrains || !(w.flags[i] & DETACHED)) && !seen.has(i)) count++;
  }
  return count;
}

for (const wet of [false, true]) {
  test('blast: rotated fragments keep falling past a narrow pier ' + (wet ? 'under water' : 'in air'), () => {
    const { s, g, w, count } = bridge(wet);
    const initial = [M.STONE, M.GLASS, M.METAL, M.WATER].map(count);
    assert.equal(stranded(w), 0);
    const cues = [];
    g.onSound = kind => cues.push(kind);
    s.explodeFromSpell(46, 21, 9, 1.35);
    assert.equal(s.explosions.count, 1);
    let rotated = false;
    for (let tick = 0; tick < 230; tick++) {
      s.step(); g.step();
      rotated ||= g.bodies.bodies.some(b => Math.abs(b.angle) > .06);
    }
    assert.ok(rotated);
    assert.equal(g.bodies.settled, 1);
    assert.equal(g.bodies.count + g.support.pendingCount + g.support.warningCount + s.particles.count, 0);
    assert.deepEqual([M.STONE, M.GLASS, M.METAL, M.WATER].map(count), initial);
    assert.equal(cues.filter(k => k === 'stress').length, 1);
    if (wet) assert.equal(cues.filter(k => k === 'splash').length, 1);
    assert.equal(stranded(w), 0, 'no orphan stone can be permanently welded to air or water');
    assert.equal(stranded(w, true), 0, 'all loose stone must also actually land, not just change flags');
    const bed = w.mat.slice(113 * w.width, 126 * w.width);
    assert.ok(bed.filter(m => m === M.STONE).length >= 6, 'severed grains reached the bed');
    const pier = 77 * w.width + 44;
    assert.ok([pier, pier + 1].some(i => w.mat[i] === M.STONE && !(w.flags[i] & DETACHED)),
      'the supported section stays on the pier');
  });
}
