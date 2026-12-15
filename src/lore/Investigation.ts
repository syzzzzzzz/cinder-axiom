import { BIOME_IDS, BIOMES, type BiomeId } from '../gameplay/Biomes';
import type { InteractiveEnemyKind } from '../gameplay/enemies/BiomeInteractiveEnemies';
import type { DungeonLab } from '../gameplay/DungeonLab';
import type { RoguelikeRun } from '../gameplay/RoguelikeRun';
import { clueMultiplier, investigate, readClues, type Lead } from './ClueChainBonuses';
import { chains, local } from './ClueChainRegistry';

export function newInvestigation() {
  return { counts: readClues(), rescued: 0, lastVault: 0, witnesses: [] as string[], abyss: false };
}

type History = ReturnType<typeof newInvestigation>;
declare module '../gameplay/RoguelikeRun' {
  interface RoguelikeRun { investigation?: History }
}
declare module '../gameplay/DungeonLab' {
  interface DungeonLab { onClue?: (message: string) => void }
}

export const investigation = (r: RoguelikeRun) => r.investigation ??= newInvestigation();

export function recordWitness(d: DungeonLab, lead: Lead, key: string, biome = d.tower?.biomeId) {
  if (!biome || d.run.debugAssisted || d.run.isSandboxed || !Object.hasOwn(chains, biome)) return false;
  const state = investigation(d.run);
  const witness = lead + ':' + key;
  if (state.witnesses.includes(witness)) return false;
  state.witnesses.push(witness);
  const c = investigate(state.counts, biome, lead);
  if (!c) return false;
  d.onClue?.(local('线索 · ', 'Clue · ') + c.title + '  ' + state.counts[c.id] + '/4');
  return true;
}

export function bindInvestigation(d: DungeonLab) {
  const biome = d.tower?.biomeId;
  const state = investigation(d.run);
  const benefits = biome && !d.run.campaign?.daily ? biome : undefined;
  Object.assign(d.enemies, {
    clueMultiplier: (source: string) => benefits ? clueMultiplier(state.counts, benefits, source) : 1,
    onPhysicalDeath: (kind: InteractiveEnemyKind) => {
      const native = BIOME_IDS.find(id => BIOMES[id].enemies.some(enemy => enemy === kind));
      return recordWitness(d, 'physical', d.run.floor + ':' + kind, native ?? biome);
    },
  });
}

export function observeInvestigation(d: DungeonLab) {
  if (!d.tower) return;
  const r: RoguelikeRun & { savedMiners?: BiomeId[] } = d.run;
  const state = investigation(r);
  if (d.tower.vault?.open && state.lastVault !== r.floor) {
    state.lastVault = r.floor;
    recordWitness(d, 'vault', String(r.floor));
  }
  if (r.savedMiners) {
    while (state.rescued < r.savedMiners.length) {
      const index = state.rescued++;
      recordWitness(d, 'rescue', String(index), r.savedMiners[index]);
    }
  }
}
