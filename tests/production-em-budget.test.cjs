const assert = require('node:assert/strict');
const { test } = require('node:test');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { GameStructures } = require('../.test-build/game/GameStructures');
const { loadCheckpoint, saveCheckpoint } = require('../.test-build/game/SimulationCheckpoint');
const { setElectromagnetism } = require('../.test-build/physics/ElectromagneticCoupling');
const M = require('../.test-build/core/materials');

test('the production watcher stays lazy with a lone ground, including when saved and cold restored', async () => {
  const sim = new SimulationEngine(64, 40);
  sim.world.set(33, 21, M.GROUND);
  sim.enableWorldElectromagnetism();
  const em = sim.electromagnetism;
  assert.equal(em.sourceCount, 1);
  assert.equal(em.flux({x0:30,y0:20,x1:35,y1:25}).rate, 0);
  assert.equal(em.allocated, false);
  let fullSteps = 0;
  const step = em.stepFields.bind(em);
  em.stepFields = state => { fullSteps++; return step(state); };
  for (let i = 0; i < 20; i++) sim.step();
  assert.equal(fullSteps, 0);
  const bytes = await saveCheckpoint(sim, new GameStructures(sim));
  assert.equal(em.allocated, false);
  const cold = await loadCheckpoint(bytes);
  const loaded = cold.sim.electromagnetism;
  assert.equal(loaded.sourceCount, 1);
  assert.equal(loaded.allocated, false);
  assert.equal(loaded.shouldStep(cold.sim), false);
  assert.deepEqual(await saveCheckpoint(cold.sim, cold.structures), bytes);
  cold.sim.world.set(32, 21, M.VOLTAGE_SRC);
  cold.sim.step();
  assert.equal(loaded.electric.isPowered, true);
  assert.ok(loaded.electric.currentX(32, 21) > 0);
});

test('indexed terminals and conductivity changes wake real circuits, including swapped conductive packets', () => {
  const sim = new SimulationEngine(48, 32), w = sim.world;
  sim.enableWorldElectromagnetism();
  const em = sim.electromagnetism, x = 12, y = 16, i = y * w.width + x;
  w.set(x - 1, y, M.VOLTAGE_SRC);
  w.set(x + 1, y, M.GROUND);
  sim.step();
  assert.equal(em.electric.isPowered, false);
  assert.equal(em.shouldStep(sim), false, 'isolated terminals must not prolong the coupled tick');
  w.set(27, y, M.WATER);
  assert.equal(em.shouldStep(sim), false, 'remote water change cannot touch the disconnected circuit');
  w.swap(i, y * w.width + 27);
  assert.equal(em.shouldStep(sim), true);
  // This intentionally checks the exact circuit immediately: CA might drain the bridge before the next field tick.
  em.stepFields(sim);
  assert.ok(em.electric.currentX(x, y) > 0);
  w.swap(i, y * w.width + 27);
  em.stepFields(sim);
  assert.equal(em.electric.currentX(x, y), 0);
  assert.equal(em.shouldStep(sim), false);
  w.set(x, y, M.METAL);
  w.set(x + 1, y, M.VOLTAGE_SRC);
  assert.equal(em.shouldStep(sim), false, 'equal-voltage terminals with no overrides are passive');
  em.electric.setVoltage(x + 1, y, 2);
  sim.step();
  assert.ok(em.electric.currentX(x, y) > 0);
});

test('sleeping remote production AC coil wakes when entering the physical halo; explicit lab ignores the halo', () => {
  const sim = new SimulationEngine(980, 180), w = sim.world;
  sim.enableWorldElectromagnetism();
  const em = sim.electromagnetism;
  sim.setActiveWindow(10, 50, 140, 130);
  w.set(871, 85, M.AC_COIL);
  assert.equal(em.shouldStep(sim), false);
  assert.equal(em.allocated, false);
  sim.setActiveWindow(785, 50, 915, 130);
  assert.equal(em.shouldStep(sim), true);
  sim.step(); sim.step();
  const nearby = em.flux({ x0: 868, y0: 82, x1: 875, y1: 88 });
  assert.ok(nearby.flux && nearby.rate);
  const a = 85 * w.width + 871, b = a - 600;
  w.swap(a, b);
  assert.equal(em.shouldStep(sim), false, 'bounds follow packet swaps rather than size or camera movement');
  sim.setActiveWindow(10, 50, 140, 130);
  assert.equal(em.shouldStep(sim), true);
  const explicit = setElectromagnetism(w, true);
  sim.setActiveWindow(785, 50, 915, 130);
  assert.equal(explicit.shouldStep(sim), true);
});

test('cold restored disconnected production terminals do not add a coupling tick; closed current stays identical', async () => {
  for (const closed of [false, true]) {
    const sim = new SimulationEngine(48, 32), w = sim.world, structures = new GameStructures(sim);
    sim.enableWorldElectromagnetism();
    w.set(12, 16, M.VOLTAGE_SRC);
    w.set(14, 16, M.GROUND);
    if (closed) w.set(13, 16, M.METAL);
    sim.step();
    const f = await loadCheckpoint(await saveCheckpoint(sim, structures));
    assert.equal(f.sim.electromagnetism.shouldStep(f.sim), closed);
    assert.equal(f.sim.electromagnetism.electric.currentX(13, 16), sim.electromagnetism.electric.currentX(13, 16));
    for (let i = 0; i < 3; i++) { sim.step(); f.sim.step(); }
    assert.deepEqual(await saveCheckpoint(f.sim, f.structures), await saveCheckpoint(sim, structures));
  }
});
