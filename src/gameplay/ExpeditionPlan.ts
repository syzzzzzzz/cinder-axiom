import { hash } from './RewardDealer';
import { BASE_MUTATOR_IDS, available } from './Mutators';
import { ABYSS_IDS } from './AbyssMutators';
import { BIOME_IDS as biomeIds, type BiomeId } from './Biomes';
import { seededPacts, type FloorPlan } from './PactProgression';

const matrix: readonly [BiomeId,BiomeId][] = [
  ['FROZEN_VAULT','FOUNDRY'], ['FLOODED','CRYSTAL_HALL'], ['MINES','CORROSIVE'],
  ['FOUNDRY','CRYSTAL_HALL'], ['FLOODED','FROZEN_VAULT'],
];

function shuffled<T>(seed: string, items: readonly T[], key: string): T[] {
  const list = [...items];
  let h = hash(seed + ':' + key);
  for (let i = list.length - 1; i > 0; i--) {
    h = (Math.imul(h, 1664525) + 1013904223) >>> 0;
    const j = Math.floor((h / 4294967296) * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

export function pair(seed: string, depth: number) {
  return matrix[depth - 7] ?? shuffled(seed, biomeIds, 'confluence:' + depth);
}

export function pactOrder(seed: string, depth: number, legacy = false) {
  const ids = legacy ? BASE_MUTATOR_IDS : depth >= 12 ? ABYSS_IDS : available(depth);
  return shuffled(seed, ids, 'mutations:' + depth);
}

export function floorPlan(seed: string, depth: number, start?: BiomeId, legacy = false): FloorPlan {
  const roster = shuffled(seed, biomeIds, 'biomes:' + Math.floor((depth - 1) / 6));
  if (depth <= 6 && start) {
    const j = roster.indexOf(start);
    [roster[0], roster[j]] = [roster[j], roster[0]];
  }
  const order = pactOrder(seed, depth, legacy);
  if (legacy) {
    const active = depth >= 8 && depth % 4 === 0
      ? order.filter(id => id === 'PERPETUAL_DARKNESS' || id === 'VOLATILE_PRESSURE') : order;
    return { depth, biomeId: roster[(depth - 1) % 6], mutatorIds: active.slice(0, 2) };
  }
  return {
    depth,
    biomeId: depth >= 7 ? pair(seed,depth)[0] : roster[(depth - 1) % 6],
    mutatorIds: depth >= 12 ? order.slice(0, 2) : seededPacts(depth, order),
  };
}
