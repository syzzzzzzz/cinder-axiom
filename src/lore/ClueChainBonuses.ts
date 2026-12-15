import type { BiomeId } from '../gameplay/Biomes';
import { allChains, chains, type Family } from './ClueChainRegistry';

export const CLUE_KEY = 'cinder-axiom.clues.v1';
export type Progress = Record<string, number>;
export type Lead = 'plaque' | 'rescue' | 'vault' | 'physical';
const first: Record<Lead, number> = { plaque: 0, rescue: 1, vault: 2, physical: 3 };
const sources: Record<Family, RegExp> = {
  collapse: /落石|坍塌|压杀|断链|刚体|塌方|砸击|碎片|BREACH|crush|collapse/i,
  fire: /火焰|燃烧|点燃|热能|熔穿|灼烧|高温|熔岩|FIRE|burn|HEAT|THERMITE/i,
  blast: /爆|回燃|blast|backdraft|TNT/i,
  acid: /酸|腐蚀|acid/i,
  water: /水|蒸汽|汽压|hydro|water|steam/i,
  shock: /雷|感电|电|涡流|短路|arc|volt|shock|flux/i,
  frost: /冻|冰|碎裂|脆|cryo|ice|brittle/i,
  prism: /光|棱镜|折射|laser|prism|beam/i,
};

export function readClues(): Progress {
  const counts: Progress = {};
  try {
    const save = JSON.parse(globalThis.localStorage?.getItem(CLUE_KEY) ?? 'null');
    if (save?.version === 1) {
      for (const { id } of allChains) {
        const n = save.counts?.[id];
        if (Number.isInteger(n) && n > 0 && n <= 4) counts[id] = n;
      }
    }
  } catch { /* Unavailable storage or corrupted archive: leave unverified nodes dark. */ }
  return counts;
}

export function completedChains(counts = readClues()) {
  return allChains.reduce((n, chain) => n + Number(counts[chain.id] === chain.nodes.length), 0);
}

export function investigate(counts: Progress, biome: BiomeId, lead: Lead) {
  const choices = chains[biome];
  // A rare event can finish its own chain first; additional observations cross-reference unfinished leads.
  for (let i = 0; i < choices.length; i++) {
    const chain = choices[(first[lead] + i) % choices.length];
    const n = counts[chain.id] ?? 0;
    if (n >= chain.nodes.length) continue;
    counts[chain.id] = n + 1;
    // Replaying an older checkpoint cannot add the same evidence twice or erase newer discoveries.
    const global = readClues();
    if ((global[chain.id] ?? 0) >= n + 1) return;
    global[chain.id] = n + 1;
    try {
      globalThis.localStorage?.setItem(CLUE_KEY, JSON.stringify({ version: 1, counts: global }));
    } catch { /* The live run keeps its evidence even if storage is full. */ }
    return chain;
  }
}

export function clueMultiplier(counts: Progress, biome: BiomeId, source: string) {
  for (const c of chains[biome]) {
    if (counts[c.id] === c.nodes.length && sources[c.family].test(source)) return 1.1;
  }
  return 1;
}
