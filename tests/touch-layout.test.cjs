const { test } = require('node:test');
const assert = require('node:assert/strict');
const { KEY_NAMES, TOUCH_LAYOUT_KEY, TouchLayoutStore, parseTouchLayout, geometry } =
  require('../.test-build/input/TouchLayout.js');

test('touch layout round trip, validation and reset do not replace unrelated settings', () => {
  const memory = new Map([['volume', '0.5']]);
  const storage = { getItem: k => memory.get(k), setItem: (k, v) => memory.set(k, v) };
  const a = new TouchLayoutStore(storage);
  a.update({
    mode: 'on', floating: false, assist: false, radius: 90, deadzone: .12, opacity: 4,
    scale: .84, positions: { cast: { x: 12, y: 35 }, jump: { x: NaN, y: 150 } },
  });
  const b = new TouchLayoutStore(storage);
  assert.deepEqual(b.get(), a.get());
  assert.deepEqual(b.get().positions, { cast: { x: 12, y: 35 } });
  assert.equal(b.get().radius, 64);
  assert.equal(b.get().opacity, .80);
  assert.equal(b.get().floating, false);
  b.reset();
  assert.deepEqual(b.get(), parseTouchLayout(null));
  assert.equal(memory.get('volume'), '0.5');
  storage.setItem(TOUCH_LAYOUT_KEY, '{bad');
  assert.deepEqual(new TouchLayoutStore(storage).get(), b.get());
  assert.doesNotThrow(() => new TouchLayoutStore({ getItem() { throw 0; }, setItem() { throw 0; } }).reset());
});

test('all default battle and laboratory controls fit both viewports at the supported scales', () => {
  for (const [w, h] of [[844, 390], [915, 412], [390, 844]]) {
    for (const scale of [.8, 1, 1.35]) {
      const config = parseTouchLayout({ scale });
      for (const ids of [
        Object.keys(KEY_NAMES).filter(id => !['drawer','erase'].includes(id)),
        ['drawer', 'erase', 'pause', 'inspect', 'codex'],
      ]) {
        const boxes = [];
        for (const id of ids) {
          const { x, y, size } = geometry(id, w, h, config), r = size / 2;
          assert.ok(x-r >= 0 && x+r <= w && y-r >= 0 && y+r <= h, id);
          for (const box of boxes) {
            assert.ok(Math.abs(box.x-x) >= box.r+r || Math.abs(box.y-y) >= box.r+r, id + '/' + box.id);
          }
          boxes.push({ x, y, r, id });
        }
      }
    }
  }
});

test('old opacity default becomes 30%; custom positions and 20–80% clamps survive migration', () => {
  const data = new Map([['mininoita_touch_layout_v1', JSON.stringify({
    opacity:.72, mode:'on', positions:{ cast:{x:78,y:85} },
  })]]);
  const disk = { getItem:k=>data.get(k), setItem:(k,v)=>data.set(k,v) };
  const controls = new TouchLayoutStore(disk);
  assert.equal(controls.get().opacity,.30);
  assert.deepEqual(controls.get().positions,{ cast:{x:78,y:85} });
  controls.update({opacity:.02});
  assert.equal(new TouchLayoutStore(disk).get().opacity,.20);
  controls.update({opacity:1});
  assert.equal(new TouchLayoutStore(disk).get().opacity,.80);
});
