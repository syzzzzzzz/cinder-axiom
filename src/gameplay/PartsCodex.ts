import { ALL_PARTS as PARTS, readyRig, isRig, type PartId, type Rig } from './ModularWeapons';
import { isPart } from './PartsInventory';
import type { VaultKind } from './PhysicalVault';

export const ARCHIVE_KEY = 'cinder-axiom.parts.v1';
export const VAULT_PARTS: Record<VaultKind, readonly PartId[]> = {
  THERMAL: ['vent', 'prism', 'coolant', 'drill'],
  MAGNETIC: ['rail', 'flux', 'magnet', 'reverse'],
  FUSE: ['delay', 'mortar', 'twin', 'electrode'],
  GALVANIC: ['mercury', 'galvanic', 'acid', 'brine'],
};
export const START_KNOWN: readonly PartId[] = ['jet', 'empty', 'oil', 'igniter', 'direct'];
const common: readonly PartId[] = ['brine', 'iron', 'pulse', 'coolant', 'electrode'];
const elite: readonly PartId[] = ['rail', 'flux', 'mercury', 'delay'];
export interface RigRecipe { name: string; rig: Rig }
export interface PartArchive { known: PartId[]; recipes: RigRecipe[] }

const validName = (s: unknown): s is string =>
  typeof s === 'string' && s === s.trim() && s.length >= 1 && s.length <= 24 && !/[\x00-\x1f\x7f]/.test(s);

export function readPartsArchive(): PartArchive {
  try {
    const d: unknown = JSON.parse(globalThis.localStorage?.getItem(ARCHIVE_KEY) ?? 'null');
    if (!d || typeof d !== 'object') return { known: [], recipes: [] };
    const item = d as Partial<PartArchive>;
    const known = Array.isArray(item.known) ? [...new Set(item.known.filter(isPart))] : [];
    const recipes: RigRecipe[] = [];
    for (const q of (Array.isArray(item.recipes) ? item.recipes : []).slice(0, 24)) {
      if (q && validName(q.name) && isRig(q.rig) && readyRig(q.rig) && !recipes.some(r => r.name === q.name)) {
        recipes.push({ name: q.name, rig: { ...q.rig } });
      }
    }
    return { known, recipes };
  } catch { return { known: [], recipes: [] }; }
}

function writePartsArchive(archive: PartArchive) {
  try {
    if (!globalThis.localStorage) return false;
    globalThis.localStorage.setItem(ARCHIVE_KEY, JSON.stringify(archive));
    return true;
  } catch { return false; }
}

export function bankParts(ids: readonly PartId[]) {
  const archive = readPartsArchive();
  const next = ids.filter(id => !START_KNOWN.includes(id) && !archive.known.includes(id));
  if (!next.length) return true;
  archive.known.push(...new Set(next));
  return writePartsArchive(archive);
}

export function saveRigRecipe(raw: string, rig: Rig, limit = 24) {
  const name = raw.trim();
  if (!validName(name) || !isRig(rig) || !readyRig(rig)) return false;
  const archive = readPartsArchive();
  const i = archive.recipes.findIndex(r => r.name === name);
  const entry = { name, rig: { ...rig } };
  if (i >= 0) archive.recipes[i] = entry;
  else if (archive.recipes.length < Math.min(limit, 24)) archive.recipes.push(entry);
  else return false;
  return writePartsArchive(archive);
}

export function partClue(id: PartId) {
  if (id === 'superrail' || id === 'thermite') return 'Depth ' + (id === 'superrail' ? 8 : 12);
  const vault = Object.entries(VAULT_PARTS).find(([, ids]) => ids.includes(id))?.[0];
  const place = vault === 'THERMAL' ? '热相密库' : vault === 'MAGNETIC' ? '磁通密库' :
    vault === 'FUSE' ? '熔断密库' : vault === 'GALVANIC' ? '原电池密库' : '遭遇据点';
  return START_KNOWN.includes(id) ? '起始装配' : place + ' · 带进圣山以永久登记';
}

/** Locked advanced pieces first appear in their discovery locations, not the ordinary drop pool. */
export function choosePart(hash: number, known: readonly PartId[], special?: VaultKind | 'elite', first = false,
  held: readonly PartId[] = []): PartId {
  if (first) return 'brine';
  const unlocked = known.filter(id => !START_KNOWN.includes(id) && Object.hasOwn(PARTS, id));
  const discovered = special === 'elite' ? elite : special ? VAULT_PARTS[special] : [];
  const mixed = [...new Set(special ? [...discovered, ...unlocked] : [...common, ...unlocked])];
  const preference = special ? discovered.filter(id => !held.includes(id)) : [];
  const fresh = mixed.filter(id => !held.includes(id));
  const pool = preference.length ? preference : fresh.length ? fresh : mixed;
  return pool[(hash >>> 0) % pool.length];
}
