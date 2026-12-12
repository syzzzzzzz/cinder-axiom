const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { encodeSnapshot, decodeSnapshot } = require('../.test-build/sim-core/SnapshotCodec.js');

function fixture() {
  return {
    width: 1600, height: 960, tick: 2 ** 33 + 7, inputSequence: Number.MAX_SAFE_INTEGER,
    materialVersion: 23,
    sections: [{ id: 9, bytes: Uint8Array.of(2, 3) }, { id: 4, bytes: Uint8Array.of(1) }],
  };
}

const policy = { materialVersion: 23, requiredIds: [4, 9] };
const digest = b => createHash('sha256').update(b.subarray(0, -32)).digest();

test('PHS3 canonical little-endian directory, counters, SHA-256 and round trip', async () => {
  const source = fixture();
  const bytes = await encodeSnapshot(source);
  assert.deepEqual(source.sections.map(s => s.id), [9, 4]);
  assert.equal(Buffer.from(bytes.subarray(0, 4)).toString(), 'PHS3');
  const b = Buffer.from(bytes);
  assert.equal(b.readUInt32LE(8), source.width);
  assert.equal(b.readBigUInt64LE(16), BigInt(source.tick));
  assert.equal(b.readBigUInt64LE(24), BigInt(source.inputSequence));
  assert.deepEqual([40, 44, 48, 52, 56, 60].map(i => b.readUInt32LE(i)), [4, 64, 1, 9, 68, 2]);
  assert.deepEqual(b.subarray(-32), digest(b));
  source.sections.reverse();
  assert.deepEqual(await encodeSnapshot(source), bytes);
  const decoded = await decodeSnapshot(bytes, policy);
  assert.deepEqual(decoded, source);
  assert.deepEqual(await encodeSnapshot(decoded), bytes);
});

test('PHS3 owns bytes across async hashing, including a Node Buffer subview', async () => {
  const source = fixture();
  const encoded = encodeSnapshot(source);
  source.sections[0].bytes.fill(0);
  const bytes = await encoded;
  const input = Buffer.concat([Buffer.of(0), bytes]).subarray(1);
  const pending = decodeSnapshot(input, policy);
  input.fill(0);
  const decoded = await pending;
  assert.deepEqual(decoded.sections[1], fixture().sections[0]);
  decoded.sections[0].bytes.fill(0);
  assert.equal(bytes[64], 1);
});

test('PHS3 rejects invalid directories and headers even with a recomputed digest', async () => {
  const bytes = await encodeSnapshot(fixture());
  for (const [at, value, reason] of [
    [0, 0, /magic/], [4, 2, /schema/], [8, 0, /dimensions/], [12, 0xffffffff, /dimensions/],
    [20, 0x200000, /tick/], [28, 0x200000, /input sequence/], [32, 42, /material version/],
    [36, 0, /count/], [36, 513, /count/], [36, 3, /directory/],
    [40, 0, /invalid/], [52, 4, /duplicate/], [52, 2, /unsorted/], [52, 10, /missing/],
    [44, 40, /overlap/], [56, 64, /overlap/], [56, 72, /gap/],
    [48, 0, /length/], [60, 0xffffffff, /length/], [64, 257, /padding/],
  ]) {
    const changed = Buffer.from(bytes);
    changed.writeUInt32LE(value, at);
    changed.set(digest(changed), changed.length - 32);
    await assert.rejects(decodeSnapshot(changed, policy), reason);
  }
});

test('PHS3 fails closed on corruption, truncation, trailing data and byte budget', async () => {
  const bytes = await encodeSnapshot(fixture());
  for (const i of [8, 16, 64, bytes.length - 1]) {
    const changed = bytes.slice();
    changed[i] ^= 1;
    await assert.rejects(decodeSnapshot(changed, policy), /checksum/);
  }
  for (let i = 0; i < bytes.length; i++) {
    await assert.rejects(decodeSnapshot(bytes.subarray(0, i), policy), /PHS3/);
  }
  await assert.rejects(decodeSnapshot(Buffer.concat([bytes, Buffer.of(1)]), policy), /unexpected/);
  await assert.rejects(decodeSnapshot(bytes, { ...policy, maxBytes: bytes.length - 1 }), /byte limit/);
  await decodeSnapshot(bytes, { ...policy, maxBytes: bytes.length });
});

test('PHS3 encode rejects ambiguous or unrepresentable input', async () => {
  const s = fixture();
  const a = s.sections[0];
  for (const changes of [
    { tick: -1 }, { inputSequence: 0.1 }, { materialVersion: 2 ** 32 }, { sections: [] },
    { sections: [a, a] }, { sections: [{ id: 1, bytes: new Uint8Array() }] },
    { sections: [{ ...a, id: 2 ** 32 }] }, { sections: Array(513).fill(a) },
  ]) await assert.rejects(encodeSnapshot({ ...s, ...changes }), /PHS3/);
});
