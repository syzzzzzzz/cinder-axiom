import type { WandSlot } from './WandCatalog';

export const DIG_HOLD_MS = 200;

// A program replaces the underlying projectile. Never infer capabilities from slot number:
// all fresh runs mine with [2], but previous saves and reforged kits may mine with [1].
export function isMiningWand(w: WandSlot) {
  return !w.program && w.projectile === 'MINING_LASER';
}

export function wandHazard(w: WandSlot) {
  if (isMiningWand(w)) return 'dig';
  if (w.amplifier === 'OVERHEAT') return 'blast';
  if (w.program) return '';
  if (w.modifier === 'POWDER_PACK' || w.modifier === 'ETHER_PRIMER' ||
    w.projectile === 'ETHER_BOMB' || w.infusion?.element === 'ETHER') return 'blast';
  if (w.projectile === 'ACID_FLASK' || w.projectile === 'THERMITE_LANCE' ||
    w.infusion?.element === 'THERMITE') return 'breach';
  return '';
}
