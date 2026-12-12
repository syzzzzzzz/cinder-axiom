const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const root = process.env.MININOITA_TEST_BUILD || path.resolve(__dirname, '../.test-build');
const load = name => require(path.join(root, name));
const { SimulationEngine } = load('core/SimulationEngine');
const { setHydrostatic } = load('physics/HydrostaticPressure');
const { AIR, STONE, WATER, OIL, density } = load('core/materials');

function tube({ enabled = true, sealed = false, dam = false, liquid = WATER } = {}) {
  const sim = new SimulationEngine(64, 48);
  const w = sim.world;
  const field = setHydrostatic(w, enabled);
  for (let y = 0; y < 48; y++) for (let x = 0; x < 64; x++) {
    const arm = x >= 5 && x <= 58 && (x <= 12 || x >= 51);
    const pipe = y >= 36 && x >= 5 && x <= 58 && !(sealed && x === 32);
    const channel = dam && y < 19 && x >= 59 && x < 63;
    const catchment = dam && x >= 60 && x < 63;
    let m = STONE;
    if (y < 42 && (pipe || arm || channel || catchment)) {
      m = pipe || (arm && y >= (x < 13 ? (dam ? 2 : 9) : 29)) ? liquid : AIR;
    }
    w.set(x, y, m);
  }
  sim.dirty.curr.rect(0, 0, 63, 47);
  const count = (start = 0) => w.mat.reduce((n, m, i) => n + Number(m === liquid && i % 64 >= start), 0);
  const surface = x => {
    let y = 0;
    while (y < 48 && w.mat[y * 64 + x] !== liquid) y++;
    return y;
  };
  const initial = count();
  const run = ticks => {
    for (let n = 0; n < ticks; n++) sim.step();
    assert.equal(count(), initial);
    return [surface(8), surface(54)];
  };
  return { sim, field, run, initial, count };
}

test('pressure equalizes connected arms; disabled and one-pixel-sealed controls stay unequal', t => {
  const open = tube();
  assert.deepEqual(open.run(0), [9, 29]);
  const [left, right] = open.run(150);
  const off = tube({ enabled: false }).run(150);
  const sealed = tube({ sealed: true }).run(150);
  t.diagnostic(JSON.stringify({ left, right, off, sealed, mass: open.initial }));
  assert.ok(Math.abs(left - right) <= 1);
  assert.deepEqual(off, [9, 29]);
  assert.deepEqual(sealed, off);
  assert.equal(open.field.transfers, 0);
});

test('dam gauge pressure increases with depth and drives real overflow into a catchment', t => {
  const wet = tube({ dam: true });
  const off = tube({ dam: true, enabled: false });
  wet.run(240);
  off.run(240);
  const near = wet.field.pressureAt(8, 20);
  const deep = wet.field.pressureAt(8, 40);
  t.diagnostic(JSON.stringify({ near, deep, overflow: wet.count(60), off: off.count(60), mass: wet.initial }));
  assert.equal(deep - near, 20);
  assert.ok(wet.count(60) > 0);
  assert.equal(off.count(60), 0);
});

test('oil uses its own density; conservative discharge crosses adjacent faces only', () => {
  const { sim, field, run } = tube({ liquid: OIL });
  let swaps = 0;
  sim.world.traceSwap = (a, b) => {
    assert.equal(Math.abs((a % 64) - (b % 64)) + Math.abs((a >> 6) - (b >> 6)), 1);
    swaps++;
  };
  assert.equal(field.step(sim.dirty), 1);
  assert.ok(swaps > 50);
  assert.ok(Math.abs(field.pressureAt(8, 40) - density[OIL] * 31) < 1e-9);
  sim.world.traceSwap = undefined;
  const [a, b] = run(180);
  assert.ok(Math.abs(a - b) <= 1);
});

test('pressure state resumes without replay and emits identical checksummed fields', async () => {
  const { sim, field } = tube();
  const { GameStructures } = load('game/GameStructures');
  const { saveCheckpoint, loadCheckpoint } = load('game/SimulationCheckpoint');
  const { hydrostaticFor } = load('physics/HydrostaticPressure');
  const structures = new GameStructures(sim);
  for (let i = 0; i < 25; i++) sim.step();
  assert.ok(field.pressureSweeps > 0);
  const packet = await saveCheckpoint(sim, structures);
  const cold = await loadCheckpoint(packet);
  assert.equal(cold.sim.ticks, 25);
  assert.equal(hydrostaticFor(cold.sim.world).pressureAt(8, 40), field.pressureAt(8, 40));
  for (let i = 0; i < 110; i++) { sim.step(); cold.sim.step(); }
  assert.deepEqual(await saveCheckpoint(sim, structures), await saveCheckpoint(cold.sim, cold.structures));
});
