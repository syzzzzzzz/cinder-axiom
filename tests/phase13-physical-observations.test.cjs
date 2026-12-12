const { test } = require('node:test');
const assert = require('node:assert/strict');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { lightFuel } = require('../.test-build/core/Combustion');
const { physicsObserver } = require('../.test-build/core/PhysicalObservations');
const M = require('../.test-build/core/materials');
const { bindDiscoveries, emitDiscovery } = require('../.test-build/progression/DiscoverySignals');

test('F08 counts actual ignitions in one world, with a strict 120-tick expiry and seed reset', () => {
  for (const gap of [119, 120]) {
    const sim = new SimulationEngine(96, 48), world = sim.world, found = [];
    const stop = bindDiscoveries(world, id => found.push(id));
    function ignite(x, y) {
      world.set(x, y, M.OIL);
      assert.equal(lightFuel(world, y * world.width + x), true);
      assert.equal(lightFuel(world, y * world.width + x), false);
    }
    sim.chemistry.begin(1);
    for (let x = 1; x <= 79; x++) ignite(x, 10);
    assert.deepEqual(found, []);
    sim.chemistry.begin(1 + gap);
    ignite(80, 10);
    assert.deepEqual(found, gap === 119 ? ['F08'] : []);
    found.length = 0;
    sim.chemistry.resetSeed(42);
    ignite(1, 12);
    assert.deepEqual(found, []);
    stop();
  }
});

test('replacement on the same world detaches stale callbacks, even with the same sink', () => {
  const w = new SimulationEngine(96, 48).world, found = [], sink = id => found.push(id);
  assert.equal(physicsObserver(w), undefined);
  const stopFirst = bindDiscoveries(w, sink);
  const stale = physicsObserver(w);
  const stopSecond = bindDiscoveries(w, sink);
  stopFirst();
  stale.event('quench');
  physicsObserver(w).event('backdraft');
  emitDiscovery(w, 'D11');
  stopSecond();
  assert.equal(physicsObserver(w), undefined);
  emitDiscovery(w, 'D12');
  assert.deepEqual(found, ['F02', 'D11']);
});

test('observing heat-triggered ignition leaves the physical trajectory unchanged', () => {
  const bare = new SimulationEngine(80, 40), observed = new SimulationEngine(80, 40), found = [];
  bindDiscoveries(observed.world, id => found.push(id));
  for (const sim of [bare, observed]) {
    const w = sim.world, i = 15 * w.width + 36;
    w.set(36, 15, M.GUNPOWDER);
    w.set(37, 15, M.METAL);
    w.temp[i] = M.autoIgnitionTemp[M.GUNPOWDER] - 1;
    w.temp[i + 1] = 1200;
    sim.dirty.curr.rect(35, 14, 38, 16);
  }
  for (let t = 0; t < 12; t++) {
    bare.step();
    observed.step();
    for (const field of ['mat', 'flags', 'temp', 'tempFraction', 'phaseHeat', 'burn', 'life']) {
      assert.deepEqual(observed.world[field], bare.world[field], field);
    }
    assert.deepEqual(observed.atmosphere.oxygen, bare.atmosphere.oxygen);
    assert.deepEqual(observed.airflow.pressure, bare.airflow.pressure);
  }
  assert.ok(found.includes('T02'));
});
