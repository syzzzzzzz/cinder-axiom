const { test } = require('node:test');
const assert = require('node:assert/strict');
const { KeyBindings, formatBinding, pointerCode } = require('../.test-build/input/KeyBindings');
const { CHORD_WINDOW_MS } = require('../.test-build/input/PhysicalChords');

function fixture(store) {
  const keys = new KeyBindings(store);
  const physical = keys.physical;
  const edges = [];
  const press = (code, ms) => physical.press(code, ms, (key, token, down) => { edges.push([key, token, down]); });
  return { keys, physical, edges, press };
}

test('a configurable gameplay chord consumes both singles, regardless of order, at the 100 ms boundary', () => {
  assert.equal(CHORD_WINDOW_MS, 100);
  for (const pair of [['KeyS', 'Space'], ['Space', 'KeyS']]) {
    const { keys, physical, edges, press } = fixture();
    keys.remap('slam', 'Space+KeyS');
    assert.equal(keys.get('slam'), 'KeyS+Space');
    press(pair[0], 300);
    assert.equal(physical.held.has(pair[0]), true);
    physical.flush(399.9);
    assert.deepEqual(edges, []);
    press(pair[1], 400);
    press(pair[1], 401);
    assert.deepEqual(edges, [['KeyX', pair[1], true]]);
    physical.release(pair[0]);
    physical.release(pair[1]);
    assert.deepEqual(edges, [['KeyX', pair[1], true], ['KeyX', pair[1], false]]);
    assert.equal(physical.held.size, 0);
  }
});

test('unrelated movement is immediate, late modifiers use normal actions, and a lone quick tap survives', () => {
  const { keys, physical, edges, press } = fixture();
  keys.remap('slam', 'KeyS+Space');
  press('KeyA', 30);
  assert.deepEqual(edges, [['KeyA', 'KeyA', true]]);
  press('KeyS', 35);
  press('Space', 136);
  assert.equal(edges.at(-1)[0], 'KeyS');
  physical.release('Space');
  assert.deepEqual(edges.slice(-2), [['Space', 'Space', true], ['Space', 'Space', false]]);
  physical.release('KeyS');
  assert.deepEqual(edges.at(-1), ['KeyS', 'KeyS', false]);
  assert.ok(!edges.some(edge => edge[0] === 'KeyX'));
});

test('Shift + click remaps by physical button, no phantom cast or hold after cancel/blur, and persists on reload', () => {
  let saved;
  const store = { getItem: () => saved, setItem: (_, value) => { saved = value; } };
  const initial = fixture(store);
  const left = pointerCode(0);
  assert.equal(left, 'MouseLeft');
  assert.equal(pointerCode(1), 'MouseMiddle');
  assert.equal(pointerCode(2), 'MouseRight');
  assert.equal(pointerCode(4), '');
  initial.keys.remap('kick', 'ShiftLeft+' + left);
  const { keys, physical, edges, press } = fixture(store);
  assert.equal(keys.get('kick'), 'MouseLeft+ShiftLeft');
  assert.equal(formatBinding(keys.get('kick')), '鼠标左键 + 左 Shift');
  press('ShiftLeft', 15);
  press(left, 80);
  assert.deepEqual(edges, [['KeyF', left, true]]);
  physical.release(left);
  physical.release('ShiftLeft');
  assert.deepEqual(edges, [['KeyF', left, true], ['KeyF', left, false]]);
  press(left, 400);
  keys.cancelCast();
  physical.flush(700);
  physical.release(left);
  assert.equal(edges.length, 2);
  press('ShiftLeft', 800);
  keys.clear();
  physical.flush(1000);
  assert.equal(physical.held.size, 0);
  assert.equal(edges.length, 2);
});

test('single mouse clicks retain legacy cast even if the alternate keyboard cast is remapped', () => {
  const { keys, physical, edges, press } = fixture();
  keys.remap('cast', 'KeyQ');
  press('MouseLeft', 10);
  physical.release('MouseLeft');
  assert.deepEqual(edges, [['KeyC', 'MouseLeft', true], ['KeyC', 'MouseLeft', false]]);
  keys.remap('cast', 'ShiftLeft+MouseLeft');
  press('MouseLeft', 40);
  physical.release('MouseLeft');
  assert.equal(edges.length, 2);
});

test('browser/system chords, conflicting bindings and impossible multi-button captures are rejected', () => {
  const { keys } = fixture();
  assert.match(keys.remap('slam', 'CtrlLeft+KeyS'), /保留/);
  assert.match(keys.remap('slam', 'ControlLeft+KeyS'), /保留/);
  assert.match(keys.remap('slam', 'MetaLeft+KeyS'), /保留/);
  assert.match(keys.remap('slam', 'AltLeft+Space'), /保留/);
  assert.match(keys.remap('slam', 'ShiftLeft+Escape'), /保留/);
  assert.match(keys.remap('slam', 'MouseLeft+MouseRight'), /保留/);
  assert.equal(keys.get('slam'), 'KeyX');
  keys.remap('slam', 'Space+KeyS');
  assert.match(keys.remap('roll', 'KeyS+Space'), /已用于/);
  assert.equal(keys.get('roll'), 'ShiftLeft');
});
