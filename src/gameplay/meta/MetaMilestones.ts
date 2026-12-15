import type { AbyssId } from './AbyssParts';
import type { PartId } from '../ModularWeapons';

export const PART_TARGETS = [6, 12, 18, 23] as const;
export const DEPTH_TARGETS = [2, 3, 4, 8, 12] as const;
export const KIT_IDS = ['oil', 'storm', 'frost', 'cinder', 'lodestone', 'auger'] as const;
export const SKINS = ['default', 'brass_obsidian', 'arc_trail', 'axiom_singularity'] as const;
export type Skin = typeof SKINS[number];
export type Milestones = { count: number; depth: number; faraday: boolean; won: boolean };

export function rewards(m: Milestones, unlocked = false) {
  const n = unlocked ? 23 : m.count;
  const extra: (PartId | AbyssId)[] = [];
  if (unlocked || m.depth >= 2) extra.push('flux', 'galvanic');
  if (unlocked || m.faraday) extra.push('twin', 'vent');
  if (unlocked || m.depth >= 8) extra.push('superrail');
  if (unlocked || m.depth >= 12) extra.push('thermite');
  return {
    kits: KIT_IDS.slice(0, n >= 12 ? 6 : n >= 6 ? 4 : 2),
    recipes: n >= 18 ? 8 : n >= 6 ? 4 : 2,
    discount: n >= 12, freeRefresh: n >= 23,
    skins: SKINS.slice(0, n >= 23 ? 4 : n >= 18 ? 3 : 1),
    daily: unlocked || m.won, heat: unlocked || m.won, extra,
    rail: unlocked || m.depth >= 8, thermite: unlocked || m.depth >= 12,
  };
}

export function flags(m: Milestones) {
  return [m.count >= 6, m.count >= 12, m.count >= 18, m.count >= 23,
    m.depth >= 2, m.faraday, m.won, m.depth >= 8, m.depth >= 12];
}
