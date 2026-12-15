import type { GridWorld } from '../core/GridWorld';
import { FIELD_SECTION, type FieldSection } from '../sim-core/FieldSnapshotDirectory';
import { electromagneticFor, setElectromagnetism, type ElectromagneticCoupling } from './ElectromagneticCoupling';
import type { RigidBody2D } from './RigidBody2D';

const VERSION = 1, HEAD = 8, POLE = 28;

function need(value: boolean): asserts value {
  if (!value) throw new RangeError('PHS3: malformed coupled electromagnetic state');
}

function snapshotMotion(em: ElectromagneticCoupling, indexed: boolean) {
  const n = em.liquid.debtX.length, poles = [...em.bodyPoles.keys()].sort((a, b) => a - b);
  const head = HEAD + Number(indexed);
  const result = new Uint8Array(head + 8 * n + POLE * poles.length);
  const v = new DataView(result.buffer);
  v.setUint32(0, n, true);
  v.setUint32(4, poles.length | (em.drivenOnly ? 0x80000000 : 0), true);
  if (indexed) v.setUint8(HEAD, em.productionCache);
  let at = head;
  for (const id of poles) {
    const p = em.bodyPoles.get(id)!;
    v.setUint32(at, id, true);
    v.setFloat64(at + 4, p.mx, true);
    v.setFloat64(at + 12, p.my, true);
    v.setFloat64(at + 20, p.mz, true);
    at += POLE;
  }
  for (const lane of [em.liquid.debtX, em.liquid.debtY]) {
    for (const impulse of lane) { v.setFloat32(at, impulse, true); at += 4; }
  }
  return result;
}

function restoreMotion(em: ElectromagneticCoupling, bytes: Uint8Array, indexed: boolean) {
  const n = em.liquid.debtX.length;
  const head = HEAD + Number(indexed);
  need(bytes.length >= head);
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const config = v.getUint32(4, true), poles = config & 0x7fffffff;
  em.trackWorldSources((config >>> 31) !== 0);
  need(v.getUint32(0, true) === n && poles <= 128 && bytes.length === head + 8 * n + POLE * poles);
  const flags = indexed ? v.getUint8(HEAD) : undefined;
  need(flags === undefined || em.drivenOnly && flags <= 7);
  let at = head, previous = 0;
  for (let i = 0; i < poles; i++, at += POLE) {
    const id = v.getUint32(at, true);
    need(id > previous);
    em.setBodyPolarization(id, v.getFloat64(at + 4, true), v.getFloat64(at + 12, true), v.getFloat64(at + 20, true));
    previous = id;
  }
  for (const lane of [em.liquid.debtX, em.liquid.debtY]) for (let i = 0; i < n; i++, at += 4) {
    const value = v.getFloat32(at, true);
    need(Number.isFinite(value) && Math.abs(value) <= 2);
    lane[i] = value;
  }
  return flags;
}

export function snapshotElectromagnetic(w: GridWorld): FieldSection[] {
  const em = electromagneticFor(w);
  if (!em) return [];
  if (em.drivenOnly && !em.allocated && !em.bodyPoles.size) {
    // The dormant production watcher is state; unused solver buffers are not.
    return [{ id: FIELD_SECTION.MOMENTUM, version: 2, bytes: Uint8Array.of(1) }];
  }
  const indexed = em.drivenOnly;
  return [
    { id: FIELD_SECTION.ELECTRIC, version: VERSION, bytes: em.electric.snapshot() },
    { id: FIELD_SECTION.MAGNETIC, version: VERSION, bytes: em.magnetic.snapshot() },
    { id: FIELD_SECTION.MOMENTUM, version: indexed ? 2 : VERSION, bytes: snapshotMotion(em, indexed) },
  ];
}

export function restoreElectromagnetic(w: GridWorld, fields: readonly FieldSection[], bodies?: readonly RigidBody2D[]) {
  if (!fields.length) return;
  const [electric, magnetic, momentum] = fields;
  if (fields.length === 1 && electric.id === FIELD_SECTION.MOMENTUM && electric.version === 2) {
    need(electric.bytes.length === 1 && electric.bytes[0] === 1);
    setElectromagnetism(w, true, true);
    return;
  }
  need(fields.length === 3 && electric.id === FIELD_SECTION.ELECTRIC && magnetic.id === FIELD_SECTION.MAGNETIC &&
    momentum.id === FIELD_SECTION.MOMENTUM && electric.version === VERSION && magnetic.version === VERSION &&
    (momentum.version === VERSION || momentum.version === 2));
  const em = setElectromagnetism(w, true)!;
  const flags = restoreMotion(em, momentum.bytes, momentum.version === 2);
  em.restoreFields(electric.bytes, magnetic.bytes, bodies);
  if (flags !== undefined) em.restoreProductionCache(flags);
}
