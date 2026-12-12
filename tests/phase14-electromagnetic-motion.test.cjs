const assert = require('node:assert/strict');
const { test } = require('node:test');
const { GridWorld } = require('../.test-build/core/GridWorld');
const { DirtyChunkManager } = require('../.test-build/core/DirtyChunkManager');
const { RigidBodySystem } = require('../.test-build/physics/RigidBody2D');
const { applyRigidField, deflectPlasma, LiquidFieldImpulse } = require('../.test-build/physics/ElectromagneticDynamics');
const { ParticlePool } = require('../.test-build/physics/ParticlePool');
const { MERCURY, METAL, SPARK, STONE } = require('../.test-build/core/materials');

const flux = (normal, current = 30) => ({
  currentX: () => 0, currentY: () => current, magneticZ: () => normal,
  eddyX: () => 0, eddyY: () => 0, kelvinX: () => 0, kelvinY: () => 0,
});

test('signed sampled JxB reverses a conductive body; zero B and insulating controls do not move', () => {
  const measure = (normal, mat = METAL, current = 30) => {
    const w = new GridWorld(48, 32), r = new RigidBodySystem(w, new DirtyChunkManager(48, 32));
    const pixels = [];
    for (let y = 8; y < 12; y++) for (let x = 4; x < 10; x++) {
      w.set(x, y, mat);
      pixels.push(y * w.width + x);
    }
    assert.ok(r.extract(pixels) > 0);
    applyRigidField(r.bodies[0], flux(normal, current));
    return r.bodies[0].vx;
  };
  const positive = measure(3);
  assert.ok(positive > 0);
  assert.equal(measure(-3), -positive);
  assert.equal(measure(3, METAL, -30), -positive);
  assert.equal(measure(0), 0);
  assert.equal(measure(3, STONE), 0);
});

test('liquid impulse moves conductive parcels through available space, not walls, and preserves state', () => {
  const measure = normal => {
    const w = new GridWorld(48, 32), dirty = new DirtyChunkManager(48, 32), m = new LiquidFieldImpulse(w);
    w.set(24, 18, MERCURY);
    w.set(28, 18, STONE);
    w.temp[18 * w.width + 24] = 52;
    let moves = 0, found = -1, n = 0;
    for (let t = 0; t < 12; t++) moves += m.step(flux(normal), dirty, t);
    for (let i = 0; i < w.mat.length; i++) if (w.mat[i] === MERCURY) { found = i; n++; }
    assert.equal(n, 1);
    assert.equal(w.temp[found], 52);
    return { moves, x: found % w.width };
  };
  assert.deepEqual(measure(8), { moves: 3, x: 27 });
  assert.ok(measure(-8).x < 24);
  assert.deepEqual(measure(0), { moves: 0, x: 24 });
});


test('magnetic spin changes signed particle direction without changing speed', () => {
  const measure = normal => {
    const w = new GridWorld(24, 16), p = new ParticlePool(w, new DirtyChunkManager(24, 16));
    w.set(8, 7, SPARK);
    assert.ok(p.lift(7 * 24 + 8, 2, 0));
    deflectPlasma(p, flux(normal));
    const i = p.active[0], vy = p.vy[i];
    assert.ok(Math.abs(Math.hypot(p.vx[i], vy) - 2) < 1e-6);
    return vy;
  };
  assert.ok(measure(3) < 0);
  assert.equal(measure(-3), -measure(3));
  assert.equal(measure(0), 0);
});
