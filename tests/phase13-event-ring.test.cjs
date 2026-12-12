const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { PhysicalEventRing, observationCode: code } = require('../.test-build/core/PhysicalObservations');

test('ring keeps the ordered suffix, records overwritten kinds and bounds, and never resets seq mid-tick', () => {
  const q = new PhysicalEventRing(20, 3);
  q.beginChemistry(9);
  q.event('quench', 21);
  q.beginChemistry(9);
  q.material('woodBreak', 8, 9);
  q.structure('splash', 3.5, 1.1, 0.8);
  const rows = [];
  q.forEach((r, k) => rows.push([r.ticks[k], r.sequences[k], r.kinds[k], r.x[k], r.y[k]]));
  assert.deepEqual(rows, [
    [9, 2, code.begin, -1, -1], [9, 3, code.woodBreak, 8, 9], [9, 4, code.splash, 3, 1],
  ]);
  assert.equal(q.overflow, 2);
  assert.equal(q.lostByKind[code.begin], 1);
  assert.equal(q.lostByKind[code.quench], 1);
  q.validate(20, 10);
  q.beginChemistry(10);
  assert.equal(q.seq, 1);
  assert.equal(q.size, 1);
  assert.equal(q.overflow, 2);
  q.validate(20, 10);
  q.sequences[q.head]++;
  assert.throws(() => q.validate(20, 10), /row/);
  q.head = q.capacity;
  assert.throws(() => q.validate(20, 10), /cursor/);
  q.resetChemistry();
  q.validate(20, 10);
  assert.equal(q.overflow, 0);
  assert.equal(q.kinds[q.head], code.restart);
});

test('1000 Node ticks agree with and without dynamic discovery observer', () => {
  const output = execFileSync(process.execPath, [require.resolve('../scripts/phase13-headless-observers.cjs')]);
  assert.match(output.toString(), /PASS 1000 ticks/);
});
