const test = require('node:test');
const assert = require('node:assert/strict');
const { CastGuard } = require('../.test-build/input/CastGuard');
const { GamepadControls } = require('../.test-build/input/GamepadControls');
const { KeyBindings } = require('../.test-build/input/KeyBindings');

test('UI cast guard uses 200 ms of real time after the last protected event, including a paused clock', () => {
  const guard = new CastGuard();
  assert.equal(guard.blocked(0), false);
  guard.protect(107.25);
  for (const elapsed of [0, 1, 179, 199.99]) assert.equal(guard.blocked(107.25 + elapsed), true);
  assert.equal(guard.blocked(307.25), false);
  guard.protect(400);
  guard.protect(591);
  assert.equal(guard.blocked(790), true);
  assert.equal(guard.blocked(791), false);
});

test('pending RT or a remapped key cannot re-arm after UI closes; movement remains responsive', () => {
  let now = 0;
  const keys = new KeyBindings(), guard = new CastGuard();
  const pad = new GamepadControls(keys, () => {}, () => guard.blocked(now));
  const w = { input: { touchAxis: 0 }, player: {}, casting: false, fireTap: false };
  const device = { index: 0, axes: [.9, 0, 0, 0], buttons: Array.from({ length: 16 }, () => ({ pressed: false })) };
  function sample(pressed) {
    device.buttons[7].pressed = pressed;
    pad.sample(w, false, true, false, device);
    return [w.casting, w.fireTap];
  }
  keys.remap('cast', 'KeyB');
  keys.press('KeyB', 'cast');
  keys.press('KeyA', 'left');
  assert.deepEqual(sample(true), [true, true]);
  guard.protect(now);
  keys.cancelCast();
  pad.cancelCast();
  w.casting = w.fireTap = false;
  assert.equal(keys.release('KeyB'), null);
  assert.equal(keys.down('left'), true);
  assert.deepEqual(sample(true), [false, false]);
  sample(false);
  now = 199;
  assert.deepEqual(sample(true), [false, false]);
  now = 305;
  assert.deepEqual(sample(true), [false, false]);
  assert.ok(w.input.touchAxis > .8);
  sample(false);
  assert.deepEqual(sample(true), [true, true]);
});
