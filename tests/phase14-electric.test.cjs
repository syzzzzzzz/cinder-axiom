const assert = require('node:assert/strict');
const { test } = require('node:test');
const path = require('node:path');
const root = process.env.MININOITA_TEST_BUILD || path.resolve(__dirname, '../.test-build');
const load = id => require(path.join(root, id));
const M = load('core/materials');
const { GridWorld } = load('core/GridWorld');
const { SimulationEngine } = load('core/SimulationEngine');
const { ElectricField } = load('physics/ElectricField');

function line(w, voltage) {
  const field = new ElectricField(w);
  w.set(4, 8, M.VOLTAGE_SRC);
  w.set(20, 8, M.GROUND);
  for (let x = 5; x < 20; x++) w.set(x, 8, x >= 9 && x <= 15 ? M.SOLDER : M.COPPER);
  field.setVoltage(4, 8, voltage);
  field.step();
  return field;
}

test('no source or no conducting return: zero iterations, no fine leakage across any tile offset', () => {
  const w = new GridWorld(48, 32);
  const off = new ElectricField(w);
  off.step();
  assert.equal(off.sweeps, 0);
  for (let x = 8; x < 12; x++) {
    const f = line(w, 1);
    assert.ok(f.currentX(4, 8) > 0);
    const i = 8 * w.width + x;
    w.set(x, 8, M.AIR);
    f.step();
    assert.equal(f.sweeps, 0);
    assert.equal(f.heatAt(5, 8), 0);
    f.setConductor(i, 10);
    f.step();
    assert.ok(f.currentX(4, 8) > 0);
    assert.equal(w.mat[i], M.AIR);
    for (const m of [M.GLASS, M.STONE, M.AEROGEL]) {
      assert.ok(Number.isInteger(m));
      w.set(x, 8, m);
      f.step();
      assert.equal(f.voltageAt(x - 1, 8), 1);
      assert.equal(f.voltageAt(x + 1, 8), 0);
      assert.equal(f.currentX(x, 8), 0);
      assert.equal(f.sweeps, 0);
    }
  }
});

test('harmonic faces conserve current and Joule work, cached DC still heats; snapshot fails atomically', () => {
  const w = new GridWorld(48, 32);
  const f = line(w, 1);
  const I = f.currentX(4, 8);
  let r = 0, total = 0;
  for (let x = 4; x <= 20; x++) {
    r += (x === 4 || x === 20 ? .5 : 1) / M.properties[w.mat[x + 8 * w.width]].sigma;
    if (x < 20) assert.ok(Math.abs(f.currentX(x, 8) - I) < 1e-8);
  }
  assert.ok(Math.abs(I - 1 / r) < 1e-8 && f.residual < 1e-8);
  f.step();
  assert.equal(f.sweeps, 0);
  assert.ok(f.isPowered);
  f.forEachHeatingCell((x, y, q) => { total += q; });
  assert.ok(Math.abs(total - .05 * I) < 1e-9);
  const bytes = f.snapshot(), other = new ElectricField(w);
  other.restore(bytes);
  assert.deepEqual(other.snapshot(), bytes);
  const broken = bytes.slice();
  new DataView(broken.buffer).setFloat64(24, NaN, true);
  assert.throws(() => other.restore(broken));
  assert.throws(() => other.restore(bytes.slice(1)));
  assert.deepEqual(other.snapshot(), bytes);
  other.step();
  assert.equal(other.currentX(4, 8), I);
  other.setVoltage(4, 8, -1);
  other.step();
  assert.ok(Math.abs(other.currentX(4, 8) + I) < 1e-8);
});

test('oriented EMF drives a loop without a ground; opening it stops both signed face currents', () => {
  const w = new GridWorld(32, 32), f = new ElectricField(w);
  for (let x = 8; x <= 9; x++) for (let y = 8; y <= 9; y++) w.set(x, y, M.COPPER);
  f.setFaceEmf(8, 8, 'x', 1);
  f.step();
  const I = f.currentX(8, 8);
  assert.ok(Math.abs(I) > 0);
  assert.ok(Math.abs(f.currentY(9, 8) - I) < 1e-8);
  assert.ok(Math.abs(f.currentY(8, 8) + I) < 1e-8);
  w.set(9, 9, M.AIR);
  f.step();
  assert.equal(f.currentX(8, 8), 0);
  assert.equal(f.currentY(8, 8), 0);
});

test('solder heated through real thermal deposit melts and breaks the path only at high current', () => {
  for (const v of [1, 360]) {
    const s = new SimulationEngine(48, 32), w = s.world, f = line(w, v);
    s.dirty.curr.rect(0, 0, 47, 31);
    const deposit = (x, y, q) => s.thermal.depositEnergy(x, y, q);
    let melted = false;
    for (let t = 0; t < 350; t++) {
      f.forEachHeatingCell(deposit);
      s.step();
      melted ||= w.mat.includes(M.MOLTEN_SOLDER);
      f.step();
      if (f.currentX(4, 8) === 0) break;
    }
    assert.equal(melted, v === 360);
    assert.equal(f.currentX(4, 8) === 0, v === 360);
  }
});

test('oppositely driven wires in the same coarse row stay isolated under load', () => {
  const w = new GridWorld(48, 32);
  for (let x = 4; x <= 20; x++) {
    w.set(x, 9, M.GLASS);
    w.set(x, 10, x === 4 ? M.GROUND : x === 20 ? M.VOLTAGE_SRC : M.COPPER);
  }
  const f = line(w, 12);
  assert.ok(f.currentX(7, 8) > 0 && f.currentX(7, 10) < 0);
  for (let x = 4; x <= 20; x++) {
    assert.equal(f.currentY(x, 8), 0);
    assert.equal(f.currentY(x, 9), 0);
    assert.equal(f.heatAt(x, 9), 0);
  }
  assert.ok(f.residual < 1e-8);
});
