import { ALL_PARTS as PARTS, SLOTS, isRig, readyRig, type PartId, type Rig, type RigSlot } from './ModularWeapons';

export const TOOLBOX_CAPACITY = 64;
export const RELOAD_TICKS = 24;
export const FIELD_LOCK = '需前往安全工坊 / 圣山进行结构改装';
export const PORTABLE_WELDER = 'portable-welder';

export interface PartsInventory {
  counts: Partial<Record<PartId, number>>;
  recovered: PartId[];
  reload?: { index: number; target: PartId; remaining: number; source?: Rig };
}

export function isPart(id: unknown): id is PartId {
  return typeof id === 'string' && Object.hasOwn(PARTS, id);
}

export function newToolbox(parts: Rig): PartsInventory {
  const result: PartsInventory = { counts: {}, recovered: [] };
  for (const slot of SLOTS) {
    const id = parts[slot];
    if (id) result.counts[id] = 1;
  }
  result.counts.oil = result.counts.empty = 1;
  return result;
}

export function addPart(box: PartsInventory, id: PartId) {
  const total = Object.values(box.counts).reduce((a, b) => a + b, 0);
  if (total >= TOOLBOX_CAPACITY || (box.counts[id] ?? 0) >= 2) return false;
  box.counts[id] = (box.counts[id] ?? 0) + 1;
  if (!box.recovered.includes(id)) box.recovered.push(id);
  return true;
}

export function ownedParts(box: PartsInventory): PartId[] {
  return Object.keys(PARTS).filter(isPart).flatMap(id => Array<PartId>(box.counts[id] ?? 0).fill(id));
}

export function mayAssemble(box: PartsInventory, rigs: readonly Rig[], frame: number, next: Rig) {
  if (frame < 0 || frame >= rigs.length || !Number.isInteger(frame)) return false;
  const used: Partial<Record<PartId, number>> = {};
  for (const [i, rig] of rigs.entries()) for (const slot of SLOTS) {
    const id = (i === frame ? next : rig)[slot];
    if (id === undefined) continue;
    if (!isPart(id) || PARTS[id].slot !== slot) return false;
    used[id] = (used[id] ?? 0) + 1;
    if (used[id] > (box.counts[id] ?? 0)) return false;
  }
  return true;
}

export function editParts(box: PartsInventory, rigs: readonly Rig[], frame: number, slot: RigSlot,
  id: PartId | null, permitted: boolean): Rig | undefined {
  if (!permitted && slot !== 'PAYLOAD') return;
  if (!rigs[frame] || !SLOTS.includes(slot) || (id !== null && (!isPart(id) || PARTS[id].slot !== slot))) return;
  const next = { ...rigs[frame] };
  if (id === null) delete next[slot];
  else next[slot] = id;
  return mayAssemble(box, rigs, frame, next) ? next : undefined;
}

export function validateToolbox(raw: unknown): raw is PartsInventory {
  if (!raw || typeof raw !== 'object') return false;
  const box = raw as PartsInventory;
  if (!box.counts || Object.getPrototypeOf(box.counts) !== Object.prototype ||
      !Array.isArray(box.recovered) || box.recovered.length > Object.keys(PARTS).length ||
      !box.recovered.every(id => isPart(id) && !!box.counts[id]) ||
      new Set(box.recovered).size !== box.recovered.length) return false;
  let total = 0;
  for (const [id, n] of Object.entries(box.counts)) {
    if (!isPart(id) || !Number.isInteger(n) || n < 1 || n > 2) return false;
    total += n;
  }
  const q = box.reload;
  return total <= TOOLBOX_CAPACITY && (q === undefined || !!q && isPart(q.target) &&
    PARTS[q.target].slot === 'PAYLOAD' && !!box.counts[q.target] && Number.isInteger(q.index) &&
    q.index >= 0 && q.index < 2 && Number.isInteger(q.remaining) && q.remaining > 0 && q.remaining <= RELOAD_TICKS &&
    (q.source === undefined || isRig(q.source) && readyRig(q.source) && q.source.PAYLOAD !== q.target));
}
