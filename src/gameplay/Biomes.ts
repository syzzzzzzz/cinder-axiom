import { WOOD, STONE, ICE, CRYSTAL, WATER, OIL, ACID, LAVA, METAL } from '../core/materials';
import type { EnemyKind } from './WorldGen';
export const BIOME_IDS = [
  'MINES',
  'FLOODED',
  'CORROSIVE',
  'FOUNDRY',
  'FROZEN_VAULT',
  'CRYSTAL_HALL',
] as const;
export type BiomeId = (typeof BIOME_IDS)[number];
type Biome = {
  name: string;
  label: string;
  ambient: number;
  wall: [number, number, number];
  frame: number;
  gate: number;
  waters: readonly number[];
  enemies: readonly EnemyKind[];
};
function b(
  name: string,
  ambient: number,
  wall: Biome['wall'],
  frame: number,
  gate: number,
  waters: number[],
  enemies: EnemyKind[],
): Biome {
  return { name, label: name, ambient, wall, frame, gate, waters, enemies };
}
export const BIOMES: Record<BiomeId, Biome> = {
  MINES: b(
    '坍塌矿道',
    0.32,
    [55, 41, 34],
    WOOD,
    WOOD,
    [OIL, WATER, WATER],
    ['OIL_SLIME', 'POWDER_BEETLE', 'rock_shell_carrier', 'marsh_gas_cyst'],
  ),
  FLOODED: b(
    '水淹地牢',
    0.23,
    [22, 48, 54],
    STONE,
    WOOD,
    [WATER, WATER, WATER],
    ['ARC_DRONE', 'MIST_DAMPENER', 'arcing_hydra', 'ballast_lurker'],
  ),
  CORROSIVE: b(
    '真菌酸蚀窟',
    0.21,
    [29, 44, 32],
    STONE,
    STONE,
    [ACID, ACID, ACID],
    ['ACID_CARRIER', 'GAS_STALKER', 'alkaline_spore_sac', 'acid_drip_leech'],
  ),
  FOUNDRY: b(
    '炼金铸造厂',
    0.27,
    [57, 33, 31],
    METAL,
    STONE,
    [LAVA, WATER, LAVA],
    ['FIRE_WISP', 'MASON_GOLEM', 'mag_lev_hammerguard', 'crucible_solderer'],
  ),
  FROZEN_VAULT: b(
    '冰封储油库',
    0.29,
    [32, 46, 68],
    ICE,
    ICE,
    [OIL, WATER, OIL],
    ['FROST_MOTH', 'ICE_CHARGER', 'cryo_oil_leech', 'supercooled_brittle_spider'],
  ),
  CRYSTAL_HALL: b(
    '晶石镜厅',
    0.12,
    [28, 20, 45],
    CRYSTAL,
    CRYSTAL,
    [WATER, OIL, WATER],
    ['PRISM_TURRET', 'CRYSTAL_SPIRIT', 'refracting_prism_wraith', 'resonant_tuning_warden'],
  ),
};
