const assert = require('node:assert/strict');
const test = require('node:test');
const { CollapseLab, END_TICK } = require('../.test-build/game/CollapseLab');

function state(lab) {
  return [
    lab.tick, lab.extractionTick, lab.settledTick, lab.cues, lab.structures.snapshot(),
    lab.simulation.world.mat, lab.simulation.world.temp, lab.simulation.world.flowDir,
    lab.structures.bodies.bodies.map(({ id, n, x, y, vx, vy, angle, omega }) => ({ id, n, x, y, vx, vy, angle, omega })),
  ];
}
function advance(lab, tick) { while (lab.tick < tick) assert.equal(lab.step(), true); }

test('cut-only collapse: checkpoint input replay preserves every subsequent physics tick and pool water', () => {
  const a = new CollapseLab(), intact = new CollapseLab(), water = a.waterCount();
  assert.ok(a.apply('cut'));
  advance(a, 2);
  assert.equal(a.cues[0].kind, 'stress');
  assert.equal(a.structures.bodies.count, 0);
  const b = CollapseLab.resume(JSON.parse(JSON.stringify(a.checkpoint())));
  assert.deepEqual(state(a), state(b));
  while (a.step()) {
    assert.ok(b.step());
    assert.deepEqual(state(a), state(b));
    assert.equal(a.waterCount(), water);
  }
  advance(intact, END_TICK);
  assert.equal(intact.extractionTick, null);
  assert.equal(intact.cues.length, 0);
  assert.equal(a.extractionTick, 18);
  assert.deepEqual(a.cues.map(c => [c.kind, c.tick]), [['stress', 2], ['splash', 32]]);
  assert.equal(a.settledTick, 71);
  assert.equal(a.structures.snapshot().spalledPixels, 1);
  assert.equal(a.structures.bodies.count, 0);
});

test('identical brace inputs after a warning cancel collapse in both runs', () => {
  const a = new CollapseLab();
  assert.ok(a.apply('cut'));
  advance(a, 8);
  const b = CollapseLab.resume(a.checkpoint());
  for (const lab of [a, b]) {
    assert.ok(lab.apply('brace'));
    advance(lab, END_TICK);
    assert.equal(lab.extractionTick, null);
    assert.equal(lab.settledTick, null);
    assert.equal(lab.structures.support.warningCount, 0);
    assert.deepEqual(lab.cues.map(x => x.kind), ['stress']);
  }
  assert.deepEqual(state(a), state(b));
});

test('the bounded input replay rejects bad versions, illegal order and over-budget ticks', () => {
  for (const data of [
    null, { version: 2 }, { version: 1, tick: END_TICK + 1, inputs: [] },
    { version: 1, tick: 2, inputs: [{ action: 'brace', tick: 0 }] },
    { version: 1, tick: 2, inputs: [{ action: 'cut', tick: 2 }, { action: 'brace', tick: 1 }] },
  ]) assert.throws(() => CollapseLab.resume(data), /^Error: Invalid collapse lab/);
});
