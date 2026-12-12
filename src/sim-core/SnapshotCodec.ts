// PHS3 v1. All integers little-endian. Section producers own their payload schemas
// (including byte order); this container does not infer or restore simulator state.
// Header: magic, schema, width, height, tick:u64, inputSequence:u64, materialVersion, count.
// Sorted directory: {id, offset, length} u32 triples. Payloads padded to 4 bytes with
// zeros. Final 32 bytes: SHA-256 over everything preceding them, not authentication.
const MAGIC = 0x33534850;
const SCHEMA = 1;
const HEADER = 40;
const ENTRY = 12;
const HASH = 32;
const MAX_SECTIONS = 512;
const MAX_BYTES = 256 * 1024 * 1024;
const MAX_CELLS = 16 * 1024 * 1024;

export interface SnapshotSection {
  readonly id: number;
  readonly bytes: Uint8Array;
}

export interface SnapshotContainer {
  readonly width: number;
  readonly height: number;
  readonly tick: number;
  readonly inputSequence: number;
  readonly materialVersion: number;
  readonly sections: readonly SnapshotSection[];
}

interface DecodePolicy {
  readonly materialVersion: number;
  readonly requiredIds: readonly number[];
  readonly maxBytes?: number;
}

function check(valid: boolean, reason: string): asserts valid {
  if (!valid) throw new RangeError('PHS3: ' + reason);
}

function positive(value: number, limit = 0xffffffff) {
  return Number.isSafeInteger(value) && value >= 1 && value <= limit;
}

function validate(meta: Omit<SnapshotContainer, 'sections'>, count: number) {
  check(positive(count, MAX_SECTIONS), 'section count');
  check(positive(meta.width) && positive(meta.height) && meta.width * meta.height <= MAX_CELLS, 'dimensions');
  check(Number.isSafeInteger(meta.tick) && meta.tick >= 0, 'tick');
  check(Number.isSafeInteger(meta.inputSequence) && meta.inputSequence >= 0, 'input sequence');
  check(positive(meta.materialVersion), 'material version');
}

function aligned(n: number) {
  return Math.ceil(n / 4) * 4;
}

async function checksum(body: Uint8Array<ArrayBuffer>) {
  return new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', body));
}

export async function encodeSnapshot(snapshot: SnapshotContainer): Promise<Uint8Array> {
  const count = snapshot.sections.length;
  validate(snapshot, count);
  const sections = [...snapshot.sections].sort((a, b) => a.id - b.id);
  let offset = HEADER + count * ENTRY;
  let size = offset + HASH;
  let previous = 0;
  for (const { id, bytes } of sections) {
    check(positive(id) && id > previous, 'invalid or duplicate id');
    check(bytes instanceof Uint8Array && bytes.byteLength > 0, 'empty or invalid payload');
    previous = id;
    size += aligned(bytes.byteLength);
  }
  check(size <= MAX_BYTES, 'byte limit');
  const packet = new Uint8Array(size);
  const view = new DataView(packet.buffer);
  view.setUint32(0, MAGIC, true);
  view.setUint32(4, SCHEMA, true);
  view.setUint32(8, snapshot.width, true);
  view.setUint32(12, snapshot.height, true);
  view.setBigUint64(16, BigInt(snapshot.tick), true);
  view.setBigUint64(24, BigInt(snapshot.inputSequence), true);
  view.setUint32(32, snapshot.materialVersion, true);
  view.setUint32(36, count, true);
  let entry = HEADER;
  for (const { id, bytes } of sections) {
    view.setUint32(entry, id, true);
    view.setUint32(entry + 4, offset, true);
    view.setUint32(entry + 8, bytes.byteLength, true);
    packet.set(bytes, offset);
    offset += aligned(bytes.byteLength);
    entry += ENTRY;
  }
  packet.set(await checksum(packet.subarray(0, offset)), offset);
  return packet;
}

// Parse into private storage. The caller receives nothing until every check has
// succeeded; validate section semantics separately before committing a new world.
export async function decodeSnapshot(bytes: Uint8Array, policy: DecodePolicy): Promise<SnapshotContainer> {
  const budget = policy.maxBytes ?? MAX_BYTES;
  check(positive(budget, MAX_BYTES) && bytes.byteLength <= budget, 'byte limit');
  check(bytes.byteLength >= HEADER + HASH, 'truncated header');
  const packet = new Uint8Array(bytes);
  const view = new DataView(packet.buffer);
  const read = (at: number) => view.getUint32(at, true);
  check(read(0) === MAGIC, 'magic');
  check(read(4) === SCHEMA, 'schema version');
  const meta = {
    width: read(8), height: read(12),
    tick: Number(view.getBigUint64(16, true)),
    inputSequence: Number(view.getBigUint64(24, true)),
    materialVersion: read(32),
  };
  const count = read(36);
  validate(meta, count);
  check(meta.materialVersion === policy.materialVersion, 'material version');
  const end = packet.length - HASH;
  let offset = HEADER + count * ENTRY;
  check(offset <= end, 'truncated directory');
  const missing = new Set(policy.requiredIds);
  const sections: SnapshotSection[] = [];
  let previous = 0;
  for (let i = 0; i < count; i++) {
    const entry = HEADER + i * ENTRY;
    const id = read(entry);
    const length = read(entry + 8);
    check(id > previous, 'invalid, unsorted or duplicate id');
    check(read(entry + 4) === offset, 'overlap or gap');
    const next = offset + aligned(length);
    check(length > 0 && next <= end, 'payload length');
    for (let j = offset + length; j < next; j++) check(packet[j] === 0, 'nonzero padding');
    sections.push({ id, bytes: packet.subarray(offset, offset + length) });
    missing.delete(id);
    previous = id;
    offset = next;
  }
  check(offset === end, 'unexpected bytes');
  check(missing.size === 0, 'missing section');
  const digest = await checksum(packet.subarray(0, end));
  check(digest.every((value, i) => value === packet[end + i]), 'checksum');
  return { ...meta, sections };
}
