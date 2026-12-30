const test = require('node:test');
const assert = require('node:assert/strict');
const { CombatChord, COMBAT_CHORD_MS } = require('../.test-build/input/CombatChord');
const { TouchState } = require('../.test-build/input/TouchState');

test('ground kicks and held dash resolve exactly once on the press frame', () => {
  const chord = new CombatChord();
  for (const [air, down, dash, expected] of [
    [false, false, false, 'KeyF'], [false, true, false, 'KeyF'],
    [false, false, true, 'DashKick'], [true, false, true, 'DashKick'],
  ]) {
    chord.pressKick(100);
    assert.equal(chord.resolve(100, air, down, dash), expected);
    assert.equal(chord.resolve(200, air, down, dash), undefined);
  }
});
test('only an airborne kick waits up to 100 ms, landing settles it immediately', () => {
  const chord = new CombatChord();
  assert.equal(COMBAT_CHORD_MS, 100);
  chord.pressKick(0);
  assert.equal(chord.resolve(0, true, false, false), undefined);
  assert.equal(chord.resolve(99, true, false, false), undefined);
  assert.equal(chord.resolve(100, true, true, false), 'AirSlam');
  chord.pressKick(100);
  assert.equal(chord.resolve(200, true, false, false), 'KeyF');
  chord.pressKick(200);
  assert.equal(chord.resolve(215, false, false, false), 'KeyF');
});
test('hold down then kick, or add downward input at 80ms, both request exactly one airborne slam', () => {
  const chord = new CombatChord();
  chord.pressKick(0);
  assert.equal(chord.resolve(0, true, true, false), 'AirSlam');
  assert.equal(chord.resolve(1, true, true, false), undefined);
  chord.pressKick(1000);
  assert.equal(chord.resolve(1040, true, false, false), undefined);
  assert.equal(chord.resolve(1080, true, true, false), 'AirSlam');
  assert.equal(chord.resolve(1081, true, true, false), undefined);
});
test('a mid-roll walkable kick is a sweep; expired, repeated and focus-cancelled input is deterministic', () => {
  const chord = new CombatChord();
  chord.pressKick(0);
  assert.equal(chord.resolve(0, false, false, true), 'DashKick');
  chord.pressKick(200);
  chord.pressKick(280);
  assert.equal(chord.resolve(200 + COMBAT_CHORD_MS, false, true, false), 'KeyF');
  chord.pressKick(400);
  assert.equal(chord.resolve(501, true, true, true), 'KeyF');
  chord.pressKick(600);
  chord.clear();
  assert.equal(chord.resolve(680, true, true, true), undefined);
});
test('the kick and dash capture IDs cannot hijack three concurrently held gameplay fingers', () => {
  const t = new TouchState();
  assert.ok(t.start('stick', 100, 50, 330));
  t.move(100, 90, 330, 43, .1);
  const original = t.axis;
  assert.ok(t.start('cast', 102, 800, 280));
  assert.ok(t.start('jump', 101, 800, 360));
  assert.equal(t.start('kick', 102, 730, 241), false);
  assert.ok(t.start('interact', 103, 730, 241));
  t.move(102, 770, 275, 43, .1, 10);
  const aim = t.angle;
  t.end(103); t.end(101);
  assert.equal(t.axis, original);
  assert.equal(t.angle, aim);
  assert.equal(t.role(102), 'cast');
  t.end(102);
  assert.equal(t.axis, original);
  assert.ok(t.start('jump', 102, 800, 360));
  t.end(100);
  assert.equal(t.axis, 0);
  assert.equal(t.role(102), 'jump');
  t.clear();
  assert.equal(t.role(102), undefined);
});
