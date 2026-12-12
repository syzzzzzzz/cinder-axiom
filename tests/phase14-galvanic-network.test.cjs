const assert = require('node:assert/strict');
const { test } = require('node:test');
const path = require('node:path');
const root = process.env.MININOITA_TEST_BUILD || path.resolve(__dirname, '../.test-build');
const load = id => require(path.join(root, id));
const M = load('core/materials');
const { SimulationEngine } = load('core/SimulationEngine');
const { ElectricField } = load('physics/ElectricField');
const { GalvanicInterfaces } = load('physics/GalvanicInterfaces');

function cell(liquid, left = M.IRON, right = M.COPPER) {
  const s = new SimulationEngine(48, 32), w = s.world;
  for (let x = 5; x <= 19; x++) {
    w.set(x, 5, M.GRAPHITE);
    for (let y = 12; y < 17; y++) w.set(x, y, liquid);
  }
  for (let y = 6; y <= 15; y++) {
    w.set(5, y, left);
    w.set(19, y, right);
  }
  const f = new ElectricField(w), g = new GalvanicInterfaces(w);
  function solve() {
    const active = g.prepare(f);
    f.step();
    return active;
  }
  return { s, w, g, f, solve };
}

for (const liquid of [M.ACID, M.BRINE]) {
  test('passive cell in ' + M.properties[liquid].electrolyteClass + ': signed current, work and open EMF', () => {
    const { s, w, f, g, solve } = cell(liquid);
    assert.ok(!w.mat.includes(M.VOLTAGE_SRC) && !w.mat.includes(M.GROUND));
    assert.ok(solve());
    const i = 5 + 12 * w.width;
    assert.ok(g.anodeAt(i, i + 1));
    assert.ok(!g.anodeAt(i + 14, i + 13));
    assert.ok(f.currentX(5, 12) > 0);
    const current = -f.currentX(10, 5);
    assert.ok(current > 0 && f.heatAt(10, 5) > 0);
    const wire = 10 + w.width * 5;
    const initial = w.temp[wire] + w.tempFraction[wire];
    let work = 0;
    f.forEachHeatingCell((x, y, q) => { work += s.thermal.depositEnergy(x, y, q); });
    assert.ok(w.temp[wire] + w.tempFraction[wire] > initial);
    assert.ok(Math.abs(work - .78 * current * .05) < 1e-9);
    assert.ok(solve());
    assert.equal(f.sweeps, 0);
    assert.equal(f.currentX(10, 5), -current);
    w.set(12, 5, M.AIR);
    assert.equal(solve(), false);
    assert.equal(f.currentX(10, 5), 0);
    assert.equal(f.currentX(5, 12), 0);
    assert.equal(f.heatAt(10, 5), 0);
    assert.ok(!g.anodeAt(i, i + 1));
    assert.ok(Math.abs(f.voltageAt(19, 6) - f.voltageAt(5, 6) - .78) < 1e-8);
    w.set(12, 5, M.GRAPHITE);
    assert.ok(solve());
    for (let y = 12; y < 17; y++) w.set(13, y, M.GLASS);
    assert.equal(solve(), false);
    assert.equal(f.currentX(10, 5), 0);
  });
}

test('identical electrodes, exhausted bath and external bias do not inject passive current', () => {
  const { w, f, solve } = cell(M.BRINE, M.COPPER);
  assert.equal(solve(), false);
  assert.equal(f.currentX(10, 5), 0);
  for (let y = 6; y <= 15; y++) w.set(19, y, M.IRON);
  assert.ok(solve());
  assert.ok(f.currentX(10, 5) > 0);
  w.set(10, 4, M.VOLTAGE_SRC);
  assert.equal(solve(), false);
  assert.equal(f.currentX(10, 5), 0);
  w.set(10, 4, M.AIR);
  assert.ok(solve());
  for (let k = 0; k < w.size; k++) if (w.mat[k] === M.BRINE) w.set(k % w.width, Math.floor(k / w.width), M.AIR);
  assert.equal(solve(), false);
  assert.equal(f.currentX(10, 5), 0);
});
