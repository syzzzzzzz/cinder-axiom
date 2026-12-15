import { abyssBossAt } from './bosses/AbyssBossVariants';
import type { BiomeId } from './Biomes';
import { DEPTH_PACTS, DEPTH_PACT_DEPTH, type MutatorId } from './Mutators';

export interface FloorPlan {
  depth: number;
  biomeId: BiomeId;
  mutatorIds: MutatorId[];
}

export const physicalBossDepth = (depth: number) => depth === 3 || abyssBossAt(depth) === 'faraday_superconducting';
export const crucibleDepth = (depth: number) => depth === 4 || abyssBossAt(depth) === 'crucible_fission_corona';
export const pactLimit = (depth: number) => depth < 6 ? 1 : 2;
// A scripted hall has no drip vents or natural reservoirs, and its circuitry must not auto-solve.
const hallPacts: readonly MutatorId[] = ['VOLATILE_PRESSURE', 'PERPETUAL_DARKNESS'];
// D7+ starts in the biome. Restrict mutations only upon entering the separate arena.
const hall = (depth: number) => depth === 3 || depth === 4;

export function hallEffects(ids: readonly MutatorId[]) {
  return ids.filter(id => hallPacts.includes(id));
}

export function seededPacts(depth: number, order: readonly MutatorId[]) {
  if (depth < 5) return [];
  return order.slice(0, pactLimit(depth));
}

/** Keep the seed's forecast on screen after edits, with one extra option at an ordinary abyss shrine. */
export function pactOptions(depth: number, order: readonly MutatorId[]): readonly MutatorId[] {
  if (depth === DEPTH_PACT_DEPTH) return DEPTH_PACTS.map(p => p.id);
  if (hall(depth)) return hallPacts;
  const seeded = seededPacts(depth, order);
  for (const id of ['VOLATILE_PRESSURE', ...order] as const) {
    if (!seeded.includes(id)) return [...seeded, id];
  }
  return seeded;
}

export function selectPact(depth: number, current: MutatorId[], id: MutatorId | null) {
  if (id === null) return [];
  if (pactLimit(depth) === 1) return [id];
  if (current.includes(id)) return current.filter(m => m !== id);
  return [...current, id].slice(-pactLimit(depth));
}
