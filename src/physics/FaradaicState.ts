import type { GridWorld } from '../core/GridWorld';
import { MATERIAL_COUNT } from '../core/materials';
import { FIELD_SECTION, type FieldSection } from '../sim-core/FieldSnapshotDirectory';
import { electromagneticFor } from './ElectromagneticCoupling';
import { faradaicFor, setElectrochemistry } from './FaradaicChemistry';

const METRICS = ['waterParcels', 'hydrogenParcels', 'oxygenQuanta', 'oxygenRetained',
  'dissolvedParcels', 'spentCharge'] as const;
const HEADER = 8 * (2 + METRICS.length), FACE = 24;
function requireValid(safe: boolean): asserts safe {
  if (!safe) throw new RangeError('PHS3: invalid Faradaic ledger');
}

export function snapshotFaradaic(w: GridWorld): FieldSection | undefined {
  const f = faradaicFor(w);
  if (!f) return undefined;
  const keys = [...f.faces.keys()].sort((a, b) => a - b);
  const out = new Uint8Array(HEADER + FACE * keys.length + 2 * f.baseExcess.length), v = new DataView(out.buffer);
  v.setFloat64(0, w.size, true);
  v.setFloat64(8, keys.length, true);
  let at = 16;
  for (const key of METRICS) { v.setFloat64(at, f[key], true); at += 8; }
  for (const key of keys) {
    const q = f.faces.get(key)!;
    v.setUint32(at, key, true);
    v.setUint32(at + 4, q.electrode, true);
    v.setUint32(at + 8, q.parcel, true);
    v.setUint32(at + 12, q.kind, true);
    v.setFloat64(at + 16, q.charge, true);
    at += FACE;
  }
  for (const base of f.baseExcess) { v.setUint16(at, base, true); at += 2; }
  return { id: FIELD_SECTION.FARADAY, version: 1, bytes: out };
}

export function restoreFaradaic(w: GridWorld, section?: FieldSection) {
  if (!section) return;
  requireValid(section.version === 1 && !!electromagneticFor(w) && section.bytes.length >= HEADER);
  const bytes = section.bytes, v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const n = v.getFloat64(8, true), coarse = Math.ceil(w.width / 4) * Math.ceil(w.height / 4);
  requireValid(v.getFloat64(0, true) === w.size && Number.isSafeInteger(n) && n >= 0 &&
    n <= w.size * 2 && bytes.length === HEADER + FACE * n + 2 * coarse);
  const f = setElectrochemistry(w, true)!;
  let at = 16, previous = -1;
  for (const key of METRICS) {
    const value = v.getFloat64(at, true);
    requireValid(Number.isSafeInteger(value) && value >= 0);
    f[key] = value;
    at += 8;
  }
  requireValid(f.waterParcels === f.hydrogenParcels && f.oxygenQuanta === 16 * f.waterParcels &&
    f.oxygenRetained <= f.oxygenQuanta);
  for (let j = 0; j < n; j++, at += FACE) {
    const key = v.getUint32(at, true), electrode = v.getUint32(at + 4, true);
    const parcel = v.getUint32(at + 8, true), kind = v.getUint32(at + 12, true);
    const charge = v.getFloat64(at + 16, true), a = key >> 1, b = a + (key & 1 ? w.width : 1);
    requireValid(key > previous && key < 2 * w.size && b < w.size);
    requireValid((key & 1) !== 0 || a % w.width + 1 < w.width);
    requireValid(electrode === a && parcel === b || electrode === b && parcel === a);
    requireValid(kind < 131072 && (kind & 255) < MATERIAL_COUNT && ((kind >> 8) & 255) < MATERIAL_COUNT);
    requireValid(Number.isSafeInteger(charge) && Math.abs(charge) <= 20_000_000);
    f.faces.set(key, { electrode, parcel, charge, kind });
    previous = key;
  }
  for (let i = 0; i < coarse; i++, at += 2) f.baseExcess[i] = v.getUint16(at, true);
}
