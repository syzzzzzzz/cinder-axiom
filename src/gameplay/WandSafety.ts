import type { WandSlot } from './WandCatalog';

export const DIG_HOLD_MS = 200;

// A program replaces the underlying projectile. Never infer capabilities from slot number:
// either frame may hold the drill. Previous saves can still have a standalone beam.
export function isMiningWand(w: WandSlot) {
  return !w.program && w.projectile === 'MINING_LASER';
}

export function wandHazard(w: WandSlot) {
  if (isMiningWand(w)) return 'dig';
  if (w.rig?.PAYLOAD === 'acid') return 'breach';
  if (w.amplifier === 'OVERHEAT') return 'blast';
  if (w.program) return '';
  if (w.modifier === 'POWDER_PACK' || w.modifier === 'ETHER_PRIMER' ||
    w.projectile === 'ETHER_BOMB' || w.infusion?.element === 'ETHER') return 'blast';
  if (w.projectile === 'ACID_FLASK' || w.projectile === 'THERMITE_LANCE' ||
    w.infusion?.element === 'THERMITE') return 'breach';
  return '';
}
