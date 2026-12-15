import { completedChains } from '../lore/ClueChainBonuses';
import { investigation } from '../lore/Investigation';
import { readMeta } from './meta/MetaProgression';
import type { DungeonLab } from './DungeonLab';
import type { RoguelikeRun } from './RoguelikeRun';

export type EndingId = 'ending_ascend' | 'ending_abyss_conqueror' | 'ending_true_axiom';
export const ENDING_KEY = 'cinder-axiom.endings.v1';

export function endingArchive() {
  let item: Partial<Record<EndingId, boolean>> = {};
  try {
    const obj = JSON.parse(globalThis.localStorage?.getItem(ENDING_KEY) ?? 'null');
    if (obj?.version === 1) item = obj;
  } catch { /* A damaged epilogue must never prevent a new run. */ }
  const truth = item.ending_true_axiom === true;
  const ascend = item.ending_ascend === true;
  const abyss = item.ending_abyss_conqueror === true;
  return { version: 1, ending_ascend: ascend, ending_abyss_conqueror: abyss, ending_true_axiom: truth,
    cosmetics: truth, maxDifficulty: truth, abyss: ascend || truth || abyss };
}

export function archiveEnding(id: EndingId, run: RoguelikeRun) {
  if (run.debugAssisted || run.isSandboxed || run.state !== 'victory') return false;
  const archive = endingArchive();
  archive[id] = true;
  archive.abyss = true;
  archive.cosmetics = archive.maxDifficulty = archive.ending_true_axiom;
  try {
    if (!globalThis.localStorage) return false;
    globalThis.localStorage.setItem(ENDING_KEY, JSON.stringify(archive));
  } catch { return false; }
  if (typeof document !== 'undefined') document.dispatchEvent(new CustomEvent('cinder:ending', { detail: id }));
  return true;
}

export const canRewrite = (depth: number, parts: number, leads: number) =>
  depth === 4 && parts >= 20 && leads >= 18;

// Evaluate exactly once at arena creation. A cold restore inherits the actual gate, never a newer profile.
export function unlockReconstruction(run: RoguelikeRun) {
  return !run.campaign?.daily && canRewrite(run.floor, readMeta().count, completedChains(investigation(run).counts));
}

export function abyssChoice(d: DungeonLab) {
  const b = d.boss;
  if (!b?.dead || d.run.floor < 8 || !investigation(d.run).abyss || !('variantId' in b)) return false;
  return b.variantId === 'faraday_superconducting' || b.variantId === 'crucible_fission_corona';
}

export function finalChapter(d: DungeonLab): EndingId | undefined {
  const b = d.boss;
  if (!b?.dead || d.run.state !== 'choice') return;
  if (abyssChoice(d)) return 'ending_abyss_conqueror';
  if (d.run.floor !== 4) return;
  return 'reconstruction' in b && b.reconstruction ? 'ending_true_axiom' : 'ending_ascend';
}
