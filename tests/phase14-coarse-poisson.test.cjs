const assert = require('node:assert/strict');
const { test } = require('node:test');
const { CoarsePoisson } = require('../.test-build/physics/CoarsePoisson');

test('a fixed-voltage channel solves harmonic interpolation without crossing a missing face', () => {
  const p = new CoarsePoisson(8, 2, null);
  p.status.fill(1, 0, 8);
  p.kx.fill(1, 0, 7);
  p.status[0] = p.status[7] = 2;
  p.potential[7] = 7;
  const residual = p.solve(300, 1.1);
  assert.ok(residual < 1e-8);
  for (let i = 0; i < 8; i++) assert.ok(Math.abs(p.potential[i] - i) < 1e-8);
  assert.ok(p.potential.subarray(8).every(v => v === 0));
  p.kx[3] = 0;
  p.solve(300, 1.1);
  const left = Array.from(p.potential.subarray(0, 4));
  const right = Array.from(p.potential.subarray(4, 8));
  assert.ok(left.every(x => Math.abs(x) < 1e-8));
  assert.ok(right.every(x => Math.abs(x - 7) < 1e-8));
});

test('empty/inactive and pure fixed states do not schedule sweeps', () => {
  const p = new CoarsePoisson(10, 3, null);
  assert.equal(p.solve(9), 0);
  assert.equal(p.sweeps, 0);
  p.status.fill(2);
  assert.equal(p.solve(9), 0);
  assert.equal(p.sweeps, 0);
});
