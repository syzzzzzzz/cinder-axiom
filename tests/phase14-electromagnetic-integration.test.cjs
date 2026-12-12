const assert = require('node:assert/strict');
const { test } = require('node:test');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { GameStructures } = require('../.test-build/game/GameStructures');
const { setElectromagnetism, electromagneticFor } = require('../.test-build/physics/ElectromagneticCoupling');
const { loadCheckpoint, saveCheckpoint } = require('../.test-build/game/SimulationCheckpoint');
const M = require('../.test-build/core/materials');

function fixture(voltage = 12) {
  const sim = new SimulationEngine(40, 28), w = sim.world, em = setElectromagnetism(w, true);
  for (let x = 12; x <= 20; x++) {
    w.set(x, 12, x === 12 ? M.VOLTAGE_SRC : x === 20 ? M.GROUND : M.SOLDER);
  }
  em.electric.setVoltage(12, 12, voltage);
  sim.dirty.curr.rect(0, 0, w.width - 1, w.height - 1);
  return { sim, w, em };
}

test('hot and cold controls use the actual thermal solver; open molten fuse stops downstream current', () => {
  const hot = fixture(360), cold = fixture(1);
  let openAt = -1, peak = -Infinity, before = 0;
  for (let t = 1; t <= 350; t++) {
    hot.sim.step();
    cold.sim.step();
    if (t === 2) before = hot.em.electric.currentX(18, 12);
    peak = Math.max(peak, hot.w.temp[12 * hot.w.width + 16]);
    if (t > 2 && openAt < 0 && Math.abs(hot.em.electric.currentX(18, 12)) < 1e-8) openAt = t;
  }
  assert.ok(before > 1 && peak >= 200);
  assert.ok(openAt > 3);
  assert.equal(hot.em.electric.currentX(18, 12), 0);
  assert.equal(cold.w.mat[12 * cold.w.width + 16], M.SOLDER);
  assert.ok(cold.em.electric.currentX(18, 12) > 0);
  console.log(JSON.stringify({ before, peak, openAt, coldCurrent: cold.em.electric.currentX(18, 12) }));
});

test('coupled cold restore persists electric outputs, flux history and the next exact phase trajectory', async () => {
  const { sim, w, em } = fixture(12), scene = new GameStructures(sim);
  w.set(12, 8, M.AC_COIL);
  em.magnetic.coilPeriod = 8;
  for (let i = 0; i < 11; i++) sim.step();
  const bytes = await saveCheckpoint(sim, scene);
  const restored = await loadCheckpoint(bytes);
  const copy = electromagneticFor(restored.sim.world);
  assert.ok(copy);
  assert.deepEqual(await saveCheckpoint(restored.sim, restored.structures), bytes);
  assert.deepEqual(copy.magnetic.previous, em.magnetic.previous);
  assert.equal(copy.electric.currentX(16, 12), em.electric.currentX(16, 12));
  for (let i = 0; i < 14; i++) { sim.step(); restored.sim.step(); }
  assert.deepEqual(await saveCheckpoint(restored.sim, restored.structures), await saveCheckpoint(sim, scene));
});

test('no-source opt-in incurs zero solver sweeps; clearing detaches all coupled state', () => {
  const sim = new SimulationEngine(32, 20), em = setElectromagnetism(sim.world, true);
  sim.step();
  assert.equal(em.electric.sweeps, 0);
  assert.equal(em.magnetic.sweeps, 0);
  sim.clear();
  assert.equal(electromagneticFor(sim.world), undefined);
});

function transverseFixture(sign, fluid, polarity = 1) {
  const sim = new SimulationEngine(60, 40), w = sim.world, field = setElectromagnetism(w, true);
  const scene = new GameStructures(sim);
  scene.bind(true);
  for (let x = 8; x <= 44; x++) {
    w.set(x, 12, M.VOLTAGE_SRC);
    w.set(x, 17, M.GROUND);
    field.electric.setVoltage(x, 12, 80 * polarity);
  }
  const pixels = [];
  for (let y = 13; y <= 16; y++) for (let x = 19; x <= 27; x++) {
    w.set(x, y, fluid ? M.MERCURY : M.METAL);
    pixels.push(y * w.width + x);
  }
  if (!fluid) assert.ok(scene.bodies.extract(pixels) > 0);
  if (sign) for (let y = 5; y < 9; y++) for (let x = 16; x < 28; x++) {
    w.set(x, y, M.MAGNET);
    field.magnetic.setPolarization(x, y, 0, 0, sign * 8);
  }
  for (let i = 0; i < (fluid ? 12 : 1); i++) {
    sim.ticks++;
    field.stepFields(sim);
  }
  let mass = 0, center = 0;
  for (let i = 0; i < w.size; i++) if (w.mat[i] === M.MERCURY) { mass++; center += i % w.width; }
  return { vx: scene.bodies.bodies[0]?.vx, mass, displacement: mass ? center / mass - 23 : 0 };
}

test('real closed circuit plus B reversal drives a conductive slider; reversing current reverses force too', () => {
  const positive = transverseFixture(1, false), negative = transverseFixture(-1, false);
  const reversed = transverseFixture(1, false, -1), control = transverseFixture(0, false);
  assert.ok(positive.vx > 1.5);
  assert.equal(negative.vx, -positive.vx);
  assert.equal(reversed.vx, -positive.vx);
  assert.ok(Math.abs(control.vx) < .02); // the unloaded circuit's own field remains physically present
  console.log({ slider: { positive, negative, reversed, control } });
});

test('crossed-field mercury channel pumps either way without a fan and keeps all liquid', () => {
  const positive = transverseFixture(1, true), negative = transverseFixture(-1, true);
  const control = transverseFixture(0, true);
  assert.deepEqual([positive.mass, negative.mass, control.mass], [36, 36, 36]);
  assert.equal(positive.displacement, 8);
  assert.equal(negative.displacement, -8);
  assert.equal(control.displacement, 0);
  console.log({ pump: { positive, negative, control } });
});
