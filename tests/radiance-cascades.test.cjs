const test = require('node:test');
const assert = require('node:assert/strict');
const { createRadianceLayout } = require('../.test-build/render/RadianceLayout');
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

test('five equal-budget atlases cover odd logical viewport edges without partial direction tiles', () => {
  for (const [w, h] of [[1, 1], [33, 17], [427, 241], [640, 360], [1600, 960]]) {
    const layout = createRadianceLayout(w, h);
    const { atlasWidth, atlasHeight, levels } = layout;
    assert.ok(atlasWidth >= w && atlasWidth < w + 32);
    assert.ok(atlasHeight >= h && atlasHeight < h + 32);
    assert.deepEqual(levels.map(l => l.spacing), [2, 4, 8, 16, 32]);
    for (const l of levels) {
      assert.equal(l.probesX * l.probesY * l.rays, atlasWidth * atlasHeight);
      assert.equal(l.rays, l.directionSide ** 2);
      assert.equal(l.probesX * l.directionSide, atlasWidth);
      assert.equal(l.probesY * l.directionSide, atlasHeight);
    }
  }
});

test('cascade directions form nested symmetric angular cells, including diagonal rays at level zero', () => {
  const levels = createRadianceLayout(427, 241).levels;
  const angle = (l, d) => (d + 0.5) * 2 * Math.PI / l.rays;
  for (const l of levels) {
    for (let d = 0; d < l.rays; d++) {
      const theta = angle(l, d);
      near(Math.cos(theta), -Math.cos(angle(l, (d + l.rays / 2) % l.rays)));
      near(Math.sin(theta), -Math.sin(angle(l, (d + l.rays / 2) % l.rays)));
      if (l.index === 0) near(Math.abs(Math.sin(theta)), Math.SQRT1_2);
      const next = levels[l.index + 1];
      if (next) near(theta, (angle(next, 4 * d) + angle(next, 4 * d + 3)) / 2);
    }
  }
});

test('adjacent shells integrate each crossed medium exactly once, including diagonal crossings', () => {
  const levels = createRadianceLayout(427, 241).levels;
  assert.deepEqual(levels.map(l => l.tMin), [0, 2, 10, 42, 170]);
  assert.equal(levels.at(-1).tMax, 682);
  for (const [start, end] of [[0, 2], [2, 10], [1.5, 12], [9, 9 + Math.SQRT2], [35, 170], [0, 682]]) {
    let through = 1;
    for (const l of levels) {
      const distance = Math.max(0, Math.min(end, l.tMax) - Math.max(start, l.tMin));
      through *= Math.exp(-0.043 * distance);
    }
    near(through, Math.exp(-0.043 * (end - start)));
  }
});

test('invalid logical dimensions do not produce empty or fractional GPU allocations', () => {
  for (const n of [0, -1, 1.5, NaN, Infinity]) {
    assert.throws(() => createRadianceLayout(n, 32), RangeError);
    assert.throws(() => createRadianceLayout(32, n), RangeError);
  }
});

test('atlas packing round-trips every texel and bilinear edge taps stay in matching direction tiles', () => {
  const { atlasWidth, atlasHeight, levels } = createRadianceLayout(99, 65);
  for (const l of levels) {
    const side = l.directionSide;
    const pack = (px, py, d) => [px * side + d % side, py * side + Math.floor(d / side)];
    const decode = (x, y) => [Math.floor(x / side), Math.floor(y / side), (y % side) * side + x % side];
    for (let y = 0; y < atlasHeight; y++) {
      for (let x = 0; x < atlasWidth; x++) assert.deepEqual(pack(...decode(x, y)), [x, y]);
    }
    const clamp = (n, count) => Math.max(0, Math.min(count - 1, n));
    for (const [wx, wy] of [[0.5, 0.5], [l.spacing, l.spacing], [98.5, 64.5]]) {
      const cx = wx / l.spacing - 0.5;
      const cy = wy / l.spacing - 0.5;
      const tx = cx - Math.floor(cx);
      const ty = cy - Math.floor(cy);
      let weight = 0;
      for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
        const x = clamp(Math.floor(cx) + i, l.probesX);
        const y = clamp(Math.floor(cy) + j, l.probesY);
        const d = l.rays - 1;
        const uv = pack(x, y, d);
        assert.ok(uv[0] < atlasWidth && uv[1] < atlasHeight);
        assert.deepEqual(decode(...uv), [x, y, d]);
        weight += (i ? tx : 1 - tx) * (j ? ty : 1 - ty);
      }
      near(weight, 1);
    }
  }
});
