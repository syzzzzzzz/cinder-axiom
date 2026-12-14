import { reinforce } from './DungeonFoundations';
import type { GridWorld } from '../core/GridWorld';
import * as M from '../core/materials';

export const VAULT_W = 96, VAULT_H = 48;
export const VAULT_KINDS = ['THERMAL', 'MAGNETIC', 'FUSE', 'GALVANIC'] as const;
export type VaultKind = typeof VAULT_KINDS[number];

// The latch, thermal plug, electrodes and timber are not part of the bearing frame.
export function reinforceVaultFrame(w: GridWorld, ox: number, oy: number) {
  reinforce(w, ox, oy + 44, VAULT_W, 4);
  reinforce(w, ox + 48, oy, 48, 4);
  reinforce(w, ox + 92, oy + 4, 4, 40);
}

export const layouts = {
  THERMAL: [23, 31, '熔冰、截断左侧木榫，或往右槽灌水导通'],
  MAGNETIC: [21, 36, '在隔板左侧安放磁锚，吸回右侧铁栓'],
  FUSE: [24, 26, '在绝热罩上方施加交变磁通，或接通左侧过流端'],
  GALVANIC: [23, 34, '向铁铜槽灌入盐水，用原电池驱动锁舌'],
} as const;

/** Relative coordinates are also used by probes. The fixture is editable, not an abstract puzzle state. */
export function stampVault(w: GridWorld, ox: number, oy: number, kind: VaultKind) {
  if (!Number.isInteger(ox) || !Number.isInteger(oy) || w.isBedrock(ox, oy) ||
      w.isBedrock(ox + VAULT_W - 1, oy + VAULT_H - 1)) throw new RangeError('Vault bounds');
  const box = (x: number, y: number, width: number, height: number, m: number) => {
    for (let j = y; j < y + height; j++) for (let i = x; i < x + width; i++) w.set(ox + i, oy + j, m);
  };
  box(0, 0, VAULT_W, VAULT_H, M.AIR);
  box(0, 44, VAULT_W, 4, M.OBSIDIAN);
  box(48, 0, 48, 4, M.OBSIDIAN);
  box(92, 4, 4, 40, M.OBSIDIAN);
  reinforceVaultFrame(w, ox, oy);
  box(48, 4, 6, 40, M.OBSIDIAN);
  for (const y of [6, 36]) box(48, y, 6, 2, M.COPPER);
  if (kind === 'THERMAL') {
    box(4, 28, 11, 4, M.OBSIDIAN);
    box(8, 32, 3, 12, M.WOOD);
    box(17, 31, 13, 13, M.AEROGEL);
    box(20, 31, 7, 5, M.ICE);
    box(32, 33, 14, 11, M.AEROGEL);
    box(34, 33, 10, 10, M.AIR);
    box(33, 42, 1, 1, M.VOLTAGE_SRC);
    box(44, 42, 1, 1, M.GROUND);
  } else if (kind === 'MAGNETIC') {
    // Acid-resistant dielectric skin in front of a tough nonmagnetic core.
    box(24, 28, 20, 16, M.OBSIDIAN);
    box(24, 28, 1, 16, M.AEROGEL);
    box(28, 36, 13, 4, M.AIR);
    box(35, 36, 4, 4, M.IRON);
    box(17, 38, 7, 6, M.GLASS);
  } else if (kind === 'FUSE') {
    // An open drain means liquid solder can stop bridging the two graphite contacts.
    box(8, 28, 32, 16, M.AEROGEL);
    box(20, 32, 8, 4, M.SOLDER);
    box(18, 36, 12, 6, M.AIR);
    for (const x of [12, 35]) box(x, 27, 1, 8, M.GRAPHITE);
    box(12, 33, 8, 1, M.GRAPHITE);
    box(28, 33, 8, 1, M.GRAPHITE);
    box(35, 26, 1, 1, M.GROUND);
  } else {
    box(11, 34, 25, 10, M.GLASS);
    box(16, 34, 15, 9, M.AIR);
    box(15, 35, 1, 8, M.IRON);
    box(31, 35, 1, 8, M.COPPER);
    box(16, 42, 15, 1, M.GLASS);
    box(15, 43, 17, 1, M.GRAPHITE);
  }
}
