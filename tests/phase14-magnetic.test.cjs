const assert = require('node:assert/strict');
const { test } = require('node:test');
const path = require('node:path');
const root = process.env.MININOITA_TEST_BUILD || path.resolve(__dirname, '../.test-build');
const load = id => require(path.join(root, id));
const M = load('core/materials');
const { GridWorld } = load('core/GridWorld');
const { MagneticField } = load('physics/MagneticField');

function fill(w, x, y, a, b, m) {
  for (let i = x; i < x + a; i++) for (let j = y; j < y + b; j++) w.set(i, j, m);
}
function slab() {
  const w = new GridWorld(64, 56);
  fill(w, 20, 16, 24, 4, M.AC_COIL);
  fill(w, 0, 20, 64, 8, M.AEROGEL);
  fill(w, 12, 28, 40, 16, M.IRON);
  fill(w, 31, 28, 1, 16, M.GLASS);
  return w;
}

test('planar magnet induces a solenoidal B and Kelvin gradient across nonmagnetic stone', () => {
  const w = new GridWorld(64, 64), f = new MagneticField(w);
  fill(w, 20, 0, 4, 64, M.STONE);
  f.step(0);
  assert.equal(f.sweeps, 0);
  assert.equal(f.kelvinX(28, 32), 0);
  fill(w, 8, 24, 8, 12, M.MAGNET);
  f.step(1);
  assert.ok(f.kelvinX(28, 32) < 0);
  for (let y = 4; y < 60; y += 4) for (let x = 4; x < 60; x += 4) {
    const dx = f.magneticX(x + 4, y) - f.magneticX(x - 4, y);
    const dy = f.magneticY(x, y + 4) - f.magneticY(x, y - 4);
    assert.ok(Math.abs(dx + dy) < 1e-12);
  }
  fill(w, 8, 24, 8, 12, M.AIR);
  f.step(2);
  assert.equal(f.kelvinX(28, 32), 0);
  assert.equal(f.totalHeat, 0);
});

test('signed AC flux through aerogel drives closed sheet currents; DC, gap and leakage controls', () => {
  const w = slab(), f = new MagneticField(w), dc = new MagneticField(w);
  const initial = w.temp.slice(), roi = { x0: 13, y0: 29, x1: 50, y1: 42 };
  dc.coilPeriod = 0;
  let dose = 0, before = 0, peak = 0, div = 0;
  for (let t = 0; t <= 12; t++) {
    f.step(t);
    dc.step(t);
    assert.equal(dc.totalHeat, 0);
    assert.equal(dc.flux(roi).rate, 0);
    const { flux, rate } = f.flux(roi);
    if (t === 0) { peak = flux; assert.equal(rate, 0); }
    else assert.ok(Math.abs(rate - (flux - before)) < 1e-8);
    if (t === 6) assert.equal(flux, -peak);
    if (t === 12) assert.equal(flux, peak);
    before = flux;
    let sum = 0;
    for (let y = 28; y < 44; y++) for (let x = 12; x < 52; x++) {
      if (x >= 13 && x <= 50 && y >= 29 && y <= 42) sum += f.magneticZ(x, y);
      dose += f.heatAt(x, y);
      if (x === 30 || x === 31) assert.equal(f.eddyX(x, y), 0);
      if (x === 31) assert.equal(f.heatAt(x, y), 0);
      if (y === 28) assert.equal(f.eddyY(x, y - 1), 0);
      const d = f.eddyX(x, y) - f.eddyX(x - 1, y) + f.eddyY(x, y) - f.eddyY(x, y - 1);
      div = Math.max(div, Math.abs(d));
    }
    assert.ok(Math.abs(sum - flux) < 1e-8);
  }
  assert.ok(peak > 0 && dose > 0 && div < 1e-10);
  assert.deepEqual(w.temp, initial);
  console.log(JSON.stringify({ peak, dose, div }));
});

test('dipole motion transfers negative work bounded by sheet heating, never in dielectric control', () => {
  function drop(material) {
    const w = new GridWorld(64, 100), f = new MagneticField(w);
    fill(w, 16, 0, 8, 100, material);
    fill(w, 40, 0, 8, 100, material);
    const m = { x: 32, y: 12, mx: 0, my: 0, mz: 2, vx: 0, vy: 0 };
    let heat = 0, work = 0;
    for (let t = 0; t < 27; t++) {
      f.step(t, undefined, [m]);
      const loss = -f.brakingY(0) * m.vy;
      assert.ok(loss >= 0 && loss <= f.totalHeat + 1e-8);
      assert.ok(Math.abs(loss - f.eddyWork) < 1e-8);
      heat += f.totalHeat;
      work += loss;
      m.vy += .13 + f.brakingY(0) / 180;
      m.y += m.vy;
    }
    return { speed: m.vy, heat, work };
  }
  const copper = drop(M.COPPER), glass = drop(M.GLASS);
  assert.ok(copper.speed > 0 && copper.speed < glass.speed * .65 && copper.work > 0);
  assert.equal(glass.heat, 0);
  assert.equal(glass.work, 0);
  console.log(JSON.stringify({ copper, glass }));
});

test('static flux in moving conductive overlay heats by motional EMF only', () => {
  const w = new GridWorld(52, 52), f = new MagneticField(w);
  fill(w, 12, 8, 4, 4, M.MAGNET);
  f.setPolarization(13, 10, 0, 0, 1);
  let vy = 0;
  const overlay = {
    sigmaAt: (x, y) => x >= 12 && x < 20 && y >= 16 && y < 32 ? 1 : 0,
    velocityX: () => 0, velocityY: () => vy,
  };
  f.step(0, undefined, [], overlay);
  assert.equal(f.totalHeat, 0);
  vy = .5;
  f.step(1, undefined, [], overlay);
  assert.ok(f.totalHeat > 0);
  vy = 0;
  f.step(2, undefined, [], overlay);
  assert.equal(f.totalHeat, 0);
});

test('cold magnetic restore preserves AC phase history; malformed snapshots reject atomically', () => {
  const w = slab(), f = new MagneticField(w, null), copy = new MagneticField(w, null);
  w.set(4, 4, M.MAGNET);
  f.setPolarization(4, 4, 1, .1, -.5);
  for (let t = 0; t < 4; t++) f.step(t);
  const saved = f.snapshot();
  copy.restore(saved);
  assert.equal(copy.totalHeat, f.totalHeat);
  const invalid = saved.slice();
  new Float64Array(invalid.buffer)[21] = NaN;
  for (const broken of [saved.slice(0, -8), invalid]) {
    assert.throws(() => copy.restore(broken), RangeError);
    assert.deepEqual(copy.snapshot(), saved);
  }
  for (let t = 4; t < 13; t++) { f.step(t); copy.step(t); }
  assert.deepEqual(copy.snapshot(), f.snapshot());
});
