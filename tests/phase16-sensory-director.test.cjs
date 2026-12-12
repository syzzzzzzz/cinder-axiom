const assert = require('node:assert/strict');
const { test } = require('node:test');
const { SensoryDirector } = require('../.test-build/game/SensoryDirector');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { observationCode } = require('../.test-build/core/PhysicalObservations');
const M = require('../.test-build/core/materials');

test('same-tick different physical sources preserve their independent spatial voices and strong optical event', () => {
  const d = new SensoryDirector(), received = [];
  assert.equal(d.emit(10, 'hydrogen', 48, 23, 1), true);
  assert.equal(d.emit(10, 'hydrogen', 49, 24, .8), false);
  assert.equal(d.emit(10, 'hydrogen', 169, 59, .7), true);
  assert.equal(d.emit(10, 'collapse', 97, 70, 1), true);
  assert.equal(d.emit(10, 'acid', 86, 88, .7), true);
  assert.equal(d.emit(10, 'critFlux', 21, 49, .8), true);
  d.drain((kind, voice, x, y, _, seq) => received.push([kind, voice, x, y, seq]));
  assert.deepEqual(received, [
    ['hydrogen', 'hydrogenFlash', 48, 23, 1], ['hydrogen', 'hydrogenFlash', 169, 59, 2],
    ['collapse', 'collapse', 97, 70, 3], ['acid', 'acidBurst', 86, 88, 4],
    ['critFlux', 'inductionHit', 21, 49, 5],
  ]);
  assert.equal(d.image.x, 97);
  assert.equal(d.image.tick, 10);
  assert.equal(d.count, 0);
});
test('bounded FIFO never rewrites unread rows when consuming a frame; overflow and resets explicit', () => {
  const d = new SensoryDirector();
  for (let i = 0; i < 68; i++) d.emit(i, 'impact', i, 1);
  assert.equal(d.count, 64);
  assert.equal(d.drops, 4);
  const seqs = [];
  d.drain((k, v, x, y, f, seq) => {
    seqs.push(seq);
    if (seq === 6) d.emit(99, 'boss', 1, 1);
  });
  assert.deepEqual(seqs, Array.from({ length: 64 }, (_, i) => i + 5));
  assert.equal(d.count, 1);
  d.reset();
  assert.equal(d.count + d.drops + d.image.strength, 0);
});
test('actual hydrogen combustion commits a material-coded observer row, unlike flame or dry air', () => {
  function flash(m) {
    const sim = new SimulationEngine(56, 56), w = sim.world, events = [];
    w.set(26, 26, m);
    sim.chemistry.ignite(26 * w.width + 26);
    for (let t = 0; t < 38; t++) {
      sim.step();
      w.observations.forEach((q, k) => {
        if (q.kinds[k] === observationCode.afterIgnition && q.cause[k] === M.HYDROGEN)
          events.push([q.tick,q.x[k],q.y[k]]);
      });
    }
    return events;
  }
  const events = flash(M.HYDROGEN);
  assert.equal(events.length, 1);
  assert.ok(events[0][0] > 0 && events[0][1] >= 0 && events[0][2] >= 0);
  assert.deepEqual(flash(M.AIR), []);
  assert.deepEqual(flash(M.ETHER), []);
});
