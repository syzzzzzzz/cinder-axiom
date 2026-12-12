const { test } = require('node:test');
const assert = require('node:assert/strict');
const { ProfilerSamples } = require('../.test-build/ui/ProfilerSamples.js');

test('one presentation column aggregates every catch-up tick; idle frames contain no old physics', () => {
  const p = new ProfilerSamples();
  p.begin(); p.tick(2, 3, 4); p.tick(5, 6, 7); p.record(20, 8);
  p.begin(); p.record(12, 2);
  const s = p.snapshot();
  assert.deepEqual([s.caMs, s.thermalMs, s.airflowMs, s.renderMs], [3.5, 4.5, 5.5, 5]);
  assert.deepEqual([s.frameCount, s.fps, s.p95Ms, s.p99Ms], [2, 62.5, 20, 20]);
});

test('120-frame window evicts oldest; tails use uncapped presentation interval and nearest ranks', () => {
  const p = new ProfilerSamples(), backing = p.frame.buffer;
  p.record(3000, 0);
  for (let i = 1; i <= 120; i++) { p.begin(); p.record(i, 1); }
  assert.deepEqual([p.count, p.snapshot().p95Ms, p.snapshot().p99Ms], [120, 114, 119]);
  p.reset(); assert.equal(p.snapshot().p99Ms, 0);
  p.record(410, 0);
  assert.equal(p.snapshot().p99Ms, 410);
  assert.equal(p.frame.buffer, backing);
  assert.deepEqual(p.snapshot(), p.snapshot());
});
