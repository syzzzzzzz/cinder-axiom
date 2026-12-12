import type { MagneticField } from './MagneticField';
import type { ConductorOverlay } from './MagneticFieldEddy';

const HEADER = 8, VERSION = 1, MOUNT = 4;

function lanes(m: MagneticField) {
  return [m.az.potential, m.z.potential, m.previous, m.induced.stream.potential];
}

function need(value: unknown): asserts value {
  if (!value) throw new RangeError('PHS3 magnetic section');
}

export function snapshotMagnetic(m: MagneticField) {
  const ordered = Array.from(m.mounts.keys()).sort((a,b) => a-b);
  const data = lanes(m);
  const block = new Float64Array(HEADER + ordered.length * MOUNT + data.length * m.previous.length);
  block.set([VERSION, m.world.width, m.world.height, m.coilAmplitude, m.coilPeriod,
    Number(m.initialized), ordered.length, data.length]);
  let pos = HEADER;
  for (const id of ordered) {
    block[pos++] = id;
    block.set(m.mounts.get(id)!, pos);
    pos += 3;
  }
  for (const lane of data) { block.set(lane, pos); pos += lane.length; }
  return new Uint8Array(block.buffer);
}

export function restoreMagnetic(m: MagneticField, bytes: Uint8Array, overlay?: ConductorOverlay) {
  need(bytes.length >= HEADER * 8 && bytes.length % 8 === 0);
  const block = new Float64Array(new Uint8Array(bytes).buffer);
  const [version, width, height, amplitude, period, enabled, count, length] = block;
  const data = lanes(m);
  need(version === VERSION && width === m.world.width && height === m.world.height);
  need(Math.abs(amplitude) <= 1000 && Number.isSafeInteger(period) && (period === 0 || period >= 2));
  need(enabled === 0 || enabled === 1);
  need(Number.isSafeInteger(count) && count >= 0 && count <= m.world.size && length === data.length);
  need(block.length === HEADER + count * MOUNT + length * m.previous.length);
  need(block.every(Number.isFinite));
  let pos = HEADER, last = -1;
  for (let j = 0; j < count; j++, pos += MOUNT) {
    const id = block[pos];
    need(Number.isInteger(id) && id >= 0 && id < m.world.size && id > last);
    for (let k = 1; k <= 3; k++) need(Math.abs(block[pos + k]) <= 1000);
    last = id;
  }
  for (let i = pos; i < block.length; i++) need(Math.abs(block[i]) <= 1e15);
  m.coilAmplitude = amplitude;
  m.coilPeriod = period;
  m.initialized = !!enabled;
  m.mounts.clear();
  pos = HEADER;
  for (let j = 0; j < count; j++, pos += MOUNT) {
    m.mounts.set(block[pos], [block[pos + 1], block[pos + 2], block[pos + 3]]);
  }
  for (const lane of data) { lane.set(block.subarray(pos, pos + lane.length)); pos += lane.length; }
  m.recoverGradients();
  m.induced.recover(overlay);
}
