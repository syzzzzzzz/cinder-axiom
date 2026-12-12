const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const root = process.env.MININOITA_TEST_BUILD || path.resolve(__dirname, '../.test-build');
const { GridWorld } = require(path.join(root, 'core/GridWorld'));
const { DirtyChunkManager } = require(path.join(root, 'core/DirtyChunkManager'));
const { RigidBodySystem } = require(path.join(root, 'physics/RigidBody2D'));
const { STONE, WATER } = require(path.join(root, 'core/materials'));

test('a free collapse beam crosses a deep pool surface and deposits on its bed without losing water', () => {
  const w = new GridWorld(96, 96), r = new RigidBodySystem(w, new DirtyChunkManager(96, 96));
  const top = 60, bed = 84, beam = [];
  for (let y = top; y < bed; y++) for (let x = 0; x < w.width; x++) w.set(x, y, WATER);
  for (let x = 0; x < w.width; x++) w.set(x, bed, STONE);
  for (let y = 25; y < 29; y++) for (let x = 35; x < 59; x++) {
    w.set(x, y, STONE);
    beam.push(y * w.width + x);
  }
  assert.ok(r.extract(beam, 0, 0, .01, beam.length, 'collapse') > 0);
  let entered = false, splashes = 0;
  for (let t = 0; t < 180 && r.count; t++) {
    r.step(undefined, undefined, kind => { if (kind === 'splash') splashes++; });
    entered ||= !!r.count && r.bodies[0].y > top;
  }
  assert.ok(entered, 'dynamic center crosses the real surface before deposition');
  assert.equal(splashes, 1);
  assert.equal(r.settled, 1);
  assert.equal(w.mat.slice(top * w.width, bed * w.width).filter(m => m === STONE).length, beam.length);
  assert.equal(w.mat.filter(m => m === WATER).length, (bed - top) * w.width);
});

test('a capped pool cannot absorb a resting body until a real side outlet opens', () => {
  const w = new GridWorld(48, 48), r = new RigidBodySystem(w, new DirtyChunkManager(48, 48));
  const ids = [];
  for (let y = 10; y <= 36; y++) for (let x = 8; x <= 39; x++) {
    const wall = x === 8 || x === 39 || y === 10 || y === 36;
    w.set(x, y, wall ? STONE : WATER);
  }
  for (let y = 22; y < 26; y++) for (let x = 18; x < 26; x++) {
    w.set(x, y, STONE);
    ids.push(y * w.width + x);
  }
  assert.ok(r.extract(ids) > 0);
  for (const i of ids) w.set(i % w.width, Math.floor(i / w.width), WATER);
  const packets = () => {
    const s = [];
    for (let i = 0; i < w.size; i++) if (w.mat[i] === WATER) s.push(w.charge[i]);
    return s.sort((a, b) => a - b);
  };
  for (let i = 0; i < w.size; i++) if (w.mat[i] === WATER) w.charge[i] = i;
  const before = packets();
  for (let k = 0; k < 130; k++) r.step();
  assert.equal(r.count, 1, 'no fluid can escape the closed vessel');
  assert.deepEqual(packets(), before);
  w.set(8, 11, 0); // The lid over the rigid body remains intact.
  for (let k = 0; k < 80 && r.count; k++) r.step();
  assert.equal(r.settled, 1, 'outlet is connected but outside every submerged body column');
  assert.deepEqual(packets(), before);
});
