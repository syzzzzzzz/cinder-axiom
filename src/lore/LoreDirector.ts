import type { BiomeId } from '../gameplay/Biomes';
import { ABYSS_WHISPERS, BIOME_EPIGRAPHS, BOSS_LORE, GRADIENT_WHISPERS } from './LoreData';

export type LoreKind = 'epigraph' | 'gradient' | 'abyss' | 'boss' | 'ending';
export interface LoreMessage {
  id: string;
  text: string;
  kind: LoreKind;
  depth: number;
}

const earlyAbyss = ['DEPTH_5', 'DEPTH_6', 'DEPTH_7', 'DEPTH_8'] as const;
const phases = ['PHASE_1', 'PHASE_2', 'PHASE_3'] as const;

export interface LoreCheckpoint {
  seen: string[];
  epigraphs: string[];
  queue: LoreMessage[];
  depth: number;
  biome?: BiomeId;
  seedOffset: number;
}

export class LoreDirector {
  private readonly seen = new Set<string>();
  private readonly sessionEpigraphs = new Set<string>();
  private readonly queue: LoreMessage[] = [];
  private depth = 0;
  private biome?: BiomeId;
  private seedOffset = 0;

  checkpoint(): LoreCheckpoint {
    return { seen: [...this.seen], epigraphs: [...this.sessionEpigraphs], queue: this.queue.map(v => ({ ...v })),
      depth: this.depth, biome: this.biome, seedOffset: this.seedOffset };
  }
  restore(data: LoreCheckpoint) {
    if (!Number.isSafeInteger(data.depth) || data.depth < 0 || !Number.isSafeInteger(data.seedOffset) ||
      data.seedOffset < 0 || data.seedOffset > 0xffffffff || !Array.isArray(data.queue) ||
      !Array.isArray(data.seen) || !Array.isArray(data.epigraphs) || data.queue.length > 1024 ||
      [...data.seen, ...data.epigraphs].some(v => typeof v !== 'string')) {
      throw new RangeError('Invalid lore checkpoint');
    }
    this.seen.clear(); this.sessionEpigraphs.clear(); this.queue.length = 0;
    for (const k of data.seen) this.seen.add(k);
    for (const k of data.epigraphs) this.sessionEpigraphs.add(k);
    for (const v of data.queue) this.queue.push({ ...v });
    this.depth = data.depth; this.biome = data.biome; this.seedOffset = data.seedOffset;
  }

  startRun(seed: number | string): void {
    this.seen.clear();
    this.queue.length = 0;
    this.depth = 0;
    this.biome = undefined;
    this.seedOffset = 0;
    for (const c of String(seed)) this.seedOffset = (this.seedOffset * 31 + c.charCodeAt(0)) >>> 0;
    this.epigraph('START');
  }

  enter(biome: BiomeId, depth: number): void {
    if (!Number.isSafeInteger(depth) || depth < 1 || (this.depth === depth && this.biome === biome)) return;
    if (this.depth !== 0) {
      for (let i = this.queue.length - 1; i >= 0; --i) {
        if (this.queue[i].kind !== 'ending') this.queue.splice(i, 1);
      }
    }
    this.biome = biome;
    this.depth = depth;
    if (depth >= 5) {
      const pool = ABYSS_WHISPERS.DEPTH_9_PLUS;
      const index = (this.seedOffset + depth - 9) % pool.length;
      const text = depth < 9 ? ABYSS_WHISPERS[earlyAbyss[depth - 5]] : pool[index];
      this.add('DEPTH_' + depth, text, 'abyss');
    }
    this.epigraph(biome);
  }

  sample(temp: number, oxygen: number, pressure: number): void {
    if (!this.depth) return;
    if (temp >= 90) this.gradient('TEMP_BOILING');
    if (oxygen <= 0.45) this.gradient('OXYGEN_THIN');
    if (pressure >= 2) this.gradient('PRESSURE_HIGH');
  }

  bossPhase(phase: number): void {
    const key = phases[phase - 1];
    if (!key || this.seen.has(key)) return;
    this.queue.length = 0;
    this.add(key, BOSS_LORE[key], 'boss');
  }

  ending(choice: 'core' | 'abyss'): void {
    const key = choice === 'core' ? 'ENDING_CORE' : 'ENDING_ABYSS';
    if (this.seen.has(key)) return;
    this.queue.length = 0;
    this.add(key, BOSS_LORE[key], 'ending');
  }

  next(): LoreMessage | undefined {
    const event = this.queue.shift();
    if (event?.kind === 'epigraph') this.sessionEpigraphs.add(event.id);
    return event;
  }

  private epigraph(key: BiomeId | 'START'): void {
    if (!this.sessionEpigraphs.has(key)) this.add(key, BIOME_EPIGRAPHS[key], 'epigraph');
  }

  private gradient(key: keyof typeof GRADIENT_WHISPERS): void {
    this.add(key, GRADIENT_WHISPERS[key], 'gradient');
  }

  private add(id: string, text: string, kind: LoreKind): void {
    if (this.seen.has(id)) return;
    this.seen.add(id);
    this.queue.push({ id, text, kind, depth: this.depth });
  }
}
