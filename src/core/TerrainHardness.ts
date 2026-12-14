import type { GridWorld } from './GridWorld';
import * as M from './materials';

// Per-material-packet bits in the existing PHS3 flags lane. GridWorld.set clears both on replacement.
// Not bedrock: chemistry, editor writes and the vault's physical release mechanism still work.
export const FOUNDATION = 0x10, CRACKED = 0x40;
export type BlastKind = 'combat' | 'demolition';
export type Hardness = 'fragile' | 'masonry' | 'foundation';

export function hardness(w: GridWorld, i: number): Hardness {
  const flags = w.flags[i], m = w.mat[i];
  if (flags & FOUNDATION) return 'foundation';
  if (m === M.STONE) return flags & (CRACKED | M.BAKED_MUD) ? 'fragile' : 'masonry';
  if (m === M.OBSIDIAN || m === M.METAL || m === M.PRISM_CRYSTAL) return 'masonry';
  return 'fragile';
}

export function markCrackedStone(w: GridWorld, x: number, y: number, width: number, height: number) {
  for (let j = Math.max(0, y); j < Math.min(y + height, w.height); j++) {
    for (let k = Math.max(0, x); k < Math.min(x + width, w.width); k++) {
      const i = j * w.width + k;
      if (w.mat[i] === M.STONE && !(w.flags[i] & FOUNDATION)) w.flags[i] |= CRACKED;
    }
  }
}
