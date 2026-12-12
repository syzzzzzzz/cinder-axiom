const {test} = require('node:test');
const assert = require('node:assert/strict');
const {SimulationEngine} = require('../.test-build/core/SimulationEngine');
const {LightField} = require('../.test-build/render/LightField');
const M = require('../.test-build/core/materials');
const A = require('../.test-build/ui/PresetsArena');
const count = (w, m) => w.mat.reduce((s, v) => s + (v === m), 0);
test('cathedral has transmissive prisms, opaque piers, real sustained molten spillways and functional bowls', () => {
  const s = new SimulationEngine(), w = s.world;
  A.seedCathedralShowcase(w);
  assert.ok(count(w, M.CRYSTAL) >= 1000);
  assert.ok(count(w, M.LAVA) >= 5000);
  const sample = m => (w.lightMetaRGBA[w.mat.indexOf(m)] >>> 24);
  assert.ok(sample(M.CRYSTAL) < sample(M.STONE));
  const f = new LightField(w, s.particles);
  f.refresh();
  A.lightArenaShowcase(f, s, 14);
  assert.equal(f.pointCount, 4);
  w.set(56, 126, M.AIR);
  f.refresh();
  A.lightArenaShowcase(f, s, 14);
  assert.equal(f.pointCount, 3);
  w.set(118, 183, M.AIR);
  A.stepArenaShowcase(s, 14, 7);
  assert.equal(w.mat[183 * w.width + 118], M.LAVA);
});
test('stress seeds more than 100k mobile materials; real fireballs create changing cells without scene resets', () => {
  const s = new SimulationEngine(), w = s.world;
  A.seedStressShowcase(w);
  assert.ok(count(w, M.OIL) + count(w, M.WATER) + count(w, M.GUNPOWDER) > 100000);
  assert.ok(count(w, M.ICE) > 1500);
  const before = w.mat.slice();
  s.dirty.curr.rect(0, 0, w.width-1, w.height-1);
  for(let tick = 1; tick <= 22; tick++) {
    A.stepArenaShowcase(s, 15, tick);
    s.step();
  }
  assert.ok(w.mat.reduce((n,v,i) => n + (v !== before[i]), 0) > 1000);
  assert.ok(count(w, M.FIRE) + count(w, M.SMOKE) > 0);
  w.set(70, 1, M.METAL);
  A.stepArenaShowcase(s, 15, 36);
  assert.equal(w.mat[w.width+70], M.METAL);
});
