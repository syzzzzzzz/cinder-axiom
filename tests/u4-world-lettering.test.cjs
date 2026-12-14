const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {attachLettering, worldLabel, locateLabel} = require('../.test-build/ui/WorldLettering');

test('world and instrument labels never rasterize through low-resolution text draw calls', () => {
  const dir = path.resolve(__dirname, '../src');
  for (const file of fs.readdirSync(dir, {recursive: true})) {
    if (!file.endsWith('.ts')) continue;
    assert.doesNotMatch(fs.readFileSync(path.join(dir, file), 'utf8'), /\.(?:fillText|strokeText)\s*\(/u, file);
  }
});

test('letters are scoped to one scene, carry original world coordinates and have no canvas fallback', () => {
  const left = {}, right = {}, labels = [];
  attachLettering(left, (...args) => labels.push(args));
  worldLabel(right, '不应串入', 0, 0, 'notice');
  worldLabel(left, '酸液腐蚀', 158.6, 233, 'warning', '#ddffaa', .68);
  assert.deepEqual(labels, [['酸液腐蚀', 158.6, 233, 'warning', '#ddffaa', .68]]);
});

test('world label layout moves around existing captions, hero, map and vitals or declines a blocked slot', () => {
  const width = 692, height = 390;
  const blocks = [
    { left: 0, top: 0, right: 170, bottom: 180 },
    { left: width-155, top: 0, right: width, bottom: 160 },
    { left: 315, top: 175, right: 346, bottom: 227 },
  ];
  for (const [x, y] of [[0, 0], [692, 0], [332, 203], [332, 203], [333, 393]]) {
    const r = locateLabel(width, height, x, y, 187, 26, blocks);
    assert.ok(r && r.left >= 4 && r.right <= width-4 && r.top >= 58 && r.bottom <= height-4);
    for (const b of blocks) {
      assert.ok(r.right < b.left || r.left > b.right || r.bottom < b.top || r.top > b.bottom);
    }
    blocks.push(r);
  }
  const all = [{ left:0, right:width, top:0, bottom:height }];
  assert.equal(locateLabel(width, height, 300, 180, 112, 26, all), undefined);
});
