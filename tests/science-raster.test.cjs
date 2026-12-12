const { test } = require('node:test');
const assert = require('node:assert/strict');
const { ScienceRaster, THERMAL_STOPS } = require('../.test-build/render/ScienceRaster');

const read = (r, x, y) => Array.from(r.bytes.slice((y * r.width + x) * 4, (y * r.width + x + 1) * 4));

test('IR uses the selected world crop and exact clamped temperature anchors', () => {
  const world = { width: 16, temp: new Int16Array(16 * 5) };
  const r = new ScienceRaster(THERMAL_STOPS.length + 2, 2);
  const bytes = r.bytes;
  world.temp.set([-999, ...THERMAL_STOPS.map(a => a[0]), 3000], 2 * 16 + 3);
  world.temp[3 * 16 + 4] = 85; // halfway between 20 and 150
  r.thermal(world, 3, 2);
  assert.deepEqual(read(r, 0, 0), [175, 250, 255, 255]);
  THERMAL_STOPS.forEach(([, red, green, blue], n) => {
    assert.deepEqual(read(r, n + 1, 0), [red, green, blue, 255]);
  });
  assert.deepEqual(read(r, r.width - 1, 0), [255, 249, 237, 255]);
  assert.deepEqual(read(r, 1, 1), [47, 145, 156, 255]);
  r.thermal(world, 4, 3);
  assert.deepEqual(read(r, 0, 0), [47, 145, 156, 255]);
  assert.equal(bytes, r.bytes);
});

test('pressure sign, arrows and solid masks remain registered to the scrolling camera', () => {
  const mask = new Uint8Array(12 * 5);
  mask[1 + 12] = 1;
  const field = {
    cellSize: 4, width: 12, height: 5, originX: 24, originY: 36, solidMask: mask,
    pressureAt: (x, y) => x < 44 ? 6 : -6,
    velocityX: () => 1.4, velocityY: () => 0,
  };
  const r = new ScienceRaster(30, 15);
  r.airflow(field, 25, 37);
  assert.deepEqual(read(r, 4, 4), [11, 25, 42, 10], 'walls are not false pressure emitters');
  const positive = read(r, 10, 4), negative = read(r, 21, 4);
  assert.ok(positive[0] > positive[2] && negative[2] > negative[0]);
  assert.equal(positive[3], negative[3]);
  const arrows = [];
  for (let x = 0; x < 30; x++) {
    if (read(r, x, 1)[3] === 235) arrows.push(x + 25);
  }
  assert.ok(arrows.includes(26) && arrows.includes(27), 'nonzero +X should draw a right-facing arrow');
  r.airflow(field, 26, 38);
  assert.deepEqual(read(r, 0, 0), [210, 252, 235, 235], 'world (26,38) still has the same arrow');
  field.velocityX = () => 0;
  r.airflow(field, 26, 38);
  assert.notEqual(read(r, 0, 0)[3], 235, 'no arrows in an idle field');
});

test('atmosphere samples world-aligned gas cells and suppresses colors inside solid cells', () => {
  const flow = { originX: 4, originY: 4, width: 3, height: 1, solidMask: Uint8Array.of(0, 0, 1) };
  const gas = { oxygenAt: (x) => x < 8 ? 1 : 0, fuelAt: (x) => x < 8 ? 0 : .8 };
  const r = new ScienceRaster(12, 3);
  r.atmosphere(gas, flow, 5, 5);
  const oxygen = read(r, 0, 0), fuel = read(r, 4, 0);
  assert.ok(oxygen[2] > oxygen[0] && fuel[0] > fuel[2]);
  assert.deepEqual(read(r, 8, 1), [29, 32, 42, 255]);
  r.atmosphere(gas, flow, 6, 6);
  assert.deepEqual(read(r, 3, 1), fuel);
});
