const assert = require('node:assert/strict');
const { test } = require('node:test');
const { FrameClock, FIXED_STEP_MS, samplePhase, menuDelta, snapDisplayDelta } = require('../.test-build/game/FrameClock');

const playing = () => false;
function close(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} differs from ${expected}`);
}

test('60 Hz clock carries fractional ticks and supports death slow motion', () => {
  const clock = new FrameClock();
  let ticks = 0;
  const tick = () => { ticks++; };
  assert.equal(clock.advance(FIXED_STEP_MS * 0.75, 1, playing, tick), 0);
  assert.equal(clock.advance(FIXED_STEP_MS * 0.5, 1, playing, tick), 1);
  close(clock.accumulator, FIXED_STEP_MS * 0.25);
  assert.equal(clock.advance(FIXED_STEP_MS * 3, 0.25, playing, tick), 1);
  assert.equal(ticks, 2);
  close(clock.accumulator, 0);
});

test('clock caps catch-up after a stalled frame without replaying a backlog', () => {
  const clock = new FrameClock();
  let ticks = 0;
  assert.equal(clock.advance(12_000, 1, playing, () => { ticks++; }), 5);
  assert.equal(ticks, 5);
  assert.ok(clock.accumulator < FIXED_STEP_MS);
  assert.equal(clock.advance(0, 1, playing, () => assert.fail('no backlog tick')), 0);
});

test('hit-stop drops carry, including when the first tick requests it', () => {
  const clock = new FrameClock();
  const tick = () => assert.fail('must not tick during hit-stop');
  clock.advance(FIXED_STEP_MS * 0.5, 1, playing, tick);
  assert.equal(clock.advance(80, 1, () => true, tick), 0);
  assert.equal(clock.accumulator, 0);
  let hit = false;
  assert.equal(clock.advance(80, 1, () => hit, () => { assert.equal(hit, false); hit = true; }), 1);
  assert.equal(clock.accumulator, 0);
});

test('background visibility reset discards the pending fractional tick', () => {
  const clock = new FrameClock();
  const tick = () => assert.fail('must not tick');
  clock.advance(FIXED_STEP_MS * 0.8, 1, playing, tick);
  clock.reset();
  assert.equal(clock.advance(FIXED_STEP_MS * 0.8, 1, playing, tick), 0);
  close(clock.accumulator, FIXED_STEP_MS * 0.8);
});

test('phase sampling measures actual work and does not time an absent phase', () => {
  const untouched = () => assert.fail('inactive phases must not read the clock');
  assert.equal(samplePhase(4, undefined, untouched), 0);
  let clock = 10;
  close(samplePhase(2, () => { clock += 6; }, () => clock), 2.72);
});

test('60 Hz display snap removes 0-1-2 beat judder without altering 120 Hz, slow frames, or slow-motion', () => {
  const jitter = [16.5, 16.8, 16.6, 16.7, 16.5, 16.9, 16.6, 16.7, 16.5, 16.8];
  // Baseline without snap exhibits 0-tick and 2-tick stutter frames on realistic 60 Hz browser timestamps.
  const rawClock = new FrameClock();
  const rawSteps = jitter.map(dt => rawClock.advance(dt, 1, playing, () => {}));
  assert.ok(rawSteps.includes(0), `expected raw beat judder, got ${rawSteps}`);
  // With snapDisplayDelta every 60 Hz display frame advances exactly 1 tick.
  const smoothClock = new FrameClock();
  const smoothSteps = jitter.map(dt => smoothClock.advance(snapDisplayDelta(dt, 1), 1, playing, () => {}));
  assert.deepEqual(smoothSteps, Array(jitter.length).fill(1));
  // 120 Hz, genuinely slow frames, and non-1x timeScale stay untouched.
  assert.equal(snapDisplayDelta(8.33, 1), 8.33);
  assert.equal(snapDisplayDelta(24, 1), 24);
  assert.equal(snapDisplayDelta(16.6, 0.5), 16.6);
});

test('menu runs 20 ticks per second independently of display rate without catch-up bursts', () => {
  for (const hz of [30, 60, 120, 144]) {
    const clock = new FrameClock();
    let steps = 0;
    for (let i = 0; i < hz; i++) clock.advance(menuDelta(1000 / hz), 1, () => false, () => steps++);
    assert.equal(steps, 20);
    assert.equal(clock.advance(menuDelta(500), 1, () => false, () => steps++), 1);
  }
});
