const { test } = require('node:test');
const assert = require('node:assert/strict');
const { FrameClock, FIXED_STEP_MS } = require('../.test-build/game/FrameClock');
const { checkedTimeScale, adjacentTimeScale, cameraShortcut } = require('../.test-build/game/TimeScale');

test('camera rates alter the count of fixed ticks, not the size of a physical step', () => {
  for (const [rate, expected] of [[.05, 3], [.1, 6], [.25, 15], [1, 60]]) {
    const clock = new FrameClock(), forward = [];
    for (let frame = 1; frame <= 60; frame++)
      clock.advance(FIXED_STEP_MS, checkedTimeScale(rate), () => false, () => forward.push(frame));
    assert.equal(forward.length, expected);
    assert.equal(forward[0], 1 / rate);
    assert.equal(forward.at(-1), 60);
    // A paused repaint never pays out fractional time.
    clock.advance(50, rate, () => true, () => assert.fail('paused physics tick'));
    assert.equal(clock.accumulator, 0);
  }
});

test('playhead keys are bounded and non-enumerated values cannot bypass fixed rates', () => {
  assert.equal(cameraShortcut('Period', false), 'step');
  assert.equal(cameraShortcut('Period', true), 'ignore');
  assert.equal(cameraShortcut('KeyN', false), 'step');
  assert.equal(cameraShortcut('BracketRight', true), 'ignore');
  assert.equal(cameraShortcut('KeyA', false), null);
  assert.equal(adjacentTimeScale(1, -1), .25);
  assert.equal(adjacentTimeScale(.25, -1), .1);
  assert.equal(adjacentTimeScale(.05, -1), .05);
  assert.equal(adjacentTimeScale(.1, 1), .25);
  assert.equal(adjacentTimeScale(1, 1), 1);
  for (const value of [0, -1, 2, NaN, '0.1', .2]) assert.throws(() => checkedTimeScale(value), RangeError);
});

test('switching from slow motion carries simulated substep time, not wall time', () => {
  const clock = new FrameClock();
  let ticks = 0;
  const tick = () => ticks++;
  for (let i = 0; i < 10; i++) clock.advance(FIXED_STEP_MS, .05, () => false, tick);
  assert.equal(ticks, 0);
  clock.advance(FIXED_STEP_MS, .25, () => false, tick);
  assert.equal(ticks, 0);
  clock.advance(FIXED_STEP_MS, .25, () => false, tick);
  assert.equal(ticks, 1);
});
