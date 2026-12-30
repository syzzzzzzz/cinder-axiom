import { isBolt } from './AscensionPowers';
import { readyRig } from './ModularWeapons';
import type { WandSlot } from './WandCatalog';
import { supportsRapid } from './WandVolley';

export type Fit = 'global' | 'held' | 'other' | 'future';
export function globalPower(id: string) {
  return ['pyre','slick','mint','reload','heal'].includes(id);
}

/** Match the cast path, not just the carrier printed on a wand. Programs bypass the bolt emitter. */
export function benefitsSlot(id: string, w: WandSlot | undefined) {
  if (!w) return false;
  if (id === 'portable-welder') return !!w.rig;
  if (w.program || (w.rig && !readyRig(w.rig))) return false;
  if (id === 'siphon') return w.projectile !== 'MINING_LASER';
  if (id === 'rapid') return supportsRapid(w);
  if (id === 'pierce' || id === 'tar') return w.projectile === 'SPARK_BOLT';
  if (id === 'circuit' && !w.rig && w.modifier === 'TIMED_SPARK') return false;
  return ['double','hammer','circuit'].includes(id) && isBolt(w.projectile);
}
export function ascensionFit(id: string, slots: readonly WandSlot[], held: number): { scope: Fit; slot?: number } {
  if (globalPower(id)) return { scope:'global' };
  if (benefitsSlot(id, slots[held])) return { scope:'held' };
  const slot = slots.findIndex(w => benefitsSlot(id, w));
  return slot < 0 ? { scope:'future' } : { scope:'other', slot:slot + 1 };
}
