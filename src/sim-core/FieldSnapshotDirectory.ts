import type { SnapshotSection } from './SnapshotCodec';

export const FIELD_DIRECTORY = 0x5310;
export const FIELD_SECTION = Object.freeze({
  PRESSURE: 0x5311,
  ELECTRIC: 0x5312,
  MAGNETIC: 0x5313,
  EDDY: 0x5314,
  FARADAY: 0x5315,
  MOMENTUM: 0x5316,
});
const VERSION = 1, HEADER = 4, ENTRY = 8;
const KNOWN_IDS = new Set<number>(Object.values(FIELD_SECTION));
const MAX_PAYLOAD = 96 * 1024 * 1024;

export interface FieldSection extends SnapshotSection {
  readonly version: number;
}

function check(ok: unknown): asserts ok {
  if (!ok) throw new RangeError('PHS3 checkpoint: field directory');
}

/** Payload contents are validated by their owning solver before the restored world is published. */
export function packFieldSections(blocks: readonly FieldSection[]): SnapshotSection[] {
  check(blocks.length <= KNOWN_IDS.size);
  const sorted = [...blocks].sort((a, b) => a.id - b.id);
  const bytes = new Uint8Array(HEADER + ENTRY * sorted.length);
  const v = new DataView(bytes.buffer);
  v.setUint16(0, VERSION, true);
  v.setUint16(2, sorted.length, true);
  let previous = FIELD_DIRECTORY;
  for (const [index, block] of sorted.entries()) {
    const at = HEADER + ENTRY * index;
    const length = block.bytes.byteLength;
    check(KNOWN_IDS.has(block.id) && block.id > previous && Number.isInteger(block.version) &&
      block.version > 0 && block.version <= 0xffff && length > 0 && length <= MAX_PAYLOAD);
    previous = block.id;
    v.setUint16(at, block.id, true);
    v.setUint16(at + 2, block.version, true);
    v.setUint32(at + 4, length, true);
  }
  return [{ id: FIELD_DIRECTORY, bytes }, ...sorted];
}

/** Legacy checkpoints have no directory. Unknown or unclaimed data must fail closed. */
export function readFieldSections(sections: readonly SnapshotSection[]): FieldSection[] {
  if (sections.length === 0) return [];
  const [{ id, bytes }, ...blocks] = sections;
  check(id === FIELD_DIRECTORY && bytes.byteLength >= HEADER && blocks.length <= KNOWN_IDS.size);
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  check(v.getUint16(0, true) === VERSION && v.getUint16(2, true) === blocks.length &&
    bytes.byteLength === HEADER + ENTRY * blocks.length);
  const result: FieldSection[] = [];
  let previous = FIELD_DIRECTORY;
  for (const [index, block] of blocks.entries()) {
    const at = HEADER + ENTRY * index, version = v.getUint16(at + 2, true);
    const length = v.getUint32(at + 4, true);
    check(block.id > previous && KNOWN_IDS.has(block.id) && v.getUint16(at, true) === block.id &&
      version > 0 && length > 0 && length === block.bytes.byteLength && length <= MAX_PAYLOAD);
    previous = block.id;
    result.push({ id: block.id, version, bytes: block.bytes });
  }
  return result;
}
