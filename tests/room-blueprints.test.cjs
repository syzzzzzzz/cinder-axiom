const { test } = require('node:test');
const assert = require('node:assert/strict');
const { ROOM_BLUEPRINTS, assertRoomBlueprint, selectRoomBlueprint, mirrorOpenMask } =
  require('../.test-build/gameplay/RoomBlueprints');
test('all eleven named stamps are distinct literal 24×18 rooms with legal marks', () => {
  const sets = Object.values(ROOM_BLUEPRINTS);
  assert.equal(sets.length, 11);
  assert.equal(new Set(sets.map(r => r.join('\n'))).size, 11);
  for (const [id, rows] of Object.entries(ROOM_BLUEPRINTS)) assert.doesNotThrow(() => assertRoomBlueprint(id, rows));
  assert.throws(() => assertRoomBlueprint('short', Array(18).fill('...')), /24 tiles/);
  assert.throws(() => assertRoomBlueprint('bad', Array(18).fill('?'.repeat(24))), /invalid glyph/);
  const start = ROOM_BLUEPRINTS.START_HALL;
  assert.equal(start[16][5], 'P');
  assert.equal(start[17][5], '#');
  for (let x = 0; x < 24; x++) for (let y = 0; y < 18; y++)
    if (Math.hypot(x - 5, y - 16) <= 6) assert.ok(!'E~oaelnt'.includes(start[y][x]));
  assert.ok(ROOM_BLUEPRINTS.SECRET_VAULT.every(row => row[0] === '#' && row[23] === '#'));
});
test('east-only stubs mirror the west entrance, shafts reserve vertical doors, no bottom reservoirs', () => {
  const base = { role: 'branch', col: 1, row: 0, index: 1, openMask: 8 };
  const west = selectRoomBlueprint(base, 'FLOODED', 27);
  const east = selectRoomBlueprint({ ...base, openMask: 2 }, 'FLOODED', 27);
  assert.equal(west.id, east.id);
  assert.equal(east.openMask, mirrorOpenMask(west.openMask));
  assert.deepEqual(east.rows, west.rows.map(row => Array.from(row).reverse().join('')));
  for (let i = 0; i < 100; i++) {
    const lower = selectRoomBlueprint({ ...base, row: 2 }, 'FLOODED', i);
    assert.ok(!lower.rows[17].includes('B'));
    assert.match(selectRoomBlueprint({ ...base, openMask: 7 }, 'MINES', i).id, /^VERTICAL_SHAFT/);
  }
});
