// A bounded, deterministic demonstration. The checkpoint is an input journal, not a world save.
import { SimulationEngine } from '../core/SimulationEngine';
import { AIR, STONE, WATER } from '../core/materials';
import { GameStructures, type StructureSound } from './GameStructures';

export const WIDTH = 120, HEIGHT = 104, END_TICK = 200;
export type Action = 'cut' | 'brace';
export type Entry = Readonly<{ tick: number; action: Action }>;
export interface LabCheckpoint { version: 1; tick: number; inputs: readonly Entry[] }
export interface LabCue { kind: StructureSound; tick: number; x: number; y: number; strength: number }

export class CollapseLab {
  readonly simulation = new SimulationEngine(WIDTH, HEIGHT);
  readonly structures = new GameStructures(this.simulation);
  readonly cues: LabCue[] = [];
  readonly initialWater: number;
  private readonly inputs: Entry[] = [];
  private cut = false;
  private braced = false;
  extractionTick: number | null = null;
  settledTick: number | null = null;

  constructor() {
    const s = this.simulation;
    s.chemistry.resetSeed(0x43494e44);
    s.explosions.setSeed(0x45524158);
    this.fill(0, 91, WIDTH, 13, STONE);
    this.fill(64, 21, 7, 70, STONE);
    this.fill(32, 18, 36, 6, STONE);
    this.fill(34, 24, 4, 16, STONE);
    this.fill(30, 40, 13, 5, STONE);
    this.fill(11, 58, 4, 33, STONE);
    this.fill(58, 58, 6, 33, STONE);
    this.fill(15, 63, 43, 28, WATER);
    this.initialWater = this.waterCount();
    this.structures.bind(true);
    this.structures.onSound = (kind, x, y, strength) => this.cues.push({ kind, tick: this.tick, x, y, strength });
  }

  get tick() { return this.simulation.ticks; }
  waterCount() { return this.simulation.world.mat.reduce((n, m) => n + Number(m === WATER), 0); }

  private fill(x: number, y: number, width: number, height: number, material: number) {
    const s = this.simulation;
    for (let j = y; j < y + height; j++) for (let i = x; i < x + width; i++) {
      s.world.set(i, j, material);
      s.dirty.paint(i, j);
    }
  }

  apply(action: Action) {
    if (action === 'cut') {
      if (this.cut || this.tick >= END_TICK) return false;
      this.cut = true;
    } else {
      if (!this.cut || this.braced || !this.structures.support?.warningCount || this.extractionTick !== null) {
        return false;
      }
      this.braced = true;
    }
    this.inputs.push({ tick: this.tick, action });
    this.fill(34, 28, 4, 5, action === 'cut' ? AIR : STONE);
    return true;
  }

  step() {
    if (this.tick >= END_TICK) return false;
    this.simulation.step();
    this.structures.step();
    if (this.extractionTick === null && this.structures.bodies?.extracted) this.extractionTick = this.tick;
    if (this.settledTick === null && this.structures.bodies?.settled) this.settledTick = this.tick;
    return true;
  }

  checkpoint(): LabCheckpoint {
    return { version: 1, tick: this.tick, inputs: this.inputs.map(entry => ({ ...entry })) };
  }

  static resume(data: LabCheckpoint) {
    if (!data || data.version !== 1 || !Number.isInteger(data.tick) || data.tick < 0 || data.tick > END_TICK ||
      !Array.isArray(data.inputs) || data.inputs.length > 2) throw Error('Invalid collapse lab checkpoint');
    const lab = new CollapseLab();
    for (const entry of data.inputs) {
      if (!entry || !Number.isInteger(entry.tick) || entry.tick < lab.tick || entry.tick > data.tick ||
        (entry.action !== 'cut' && entry.action !== 'brace')) throw Error('Invalid collapse lab input');
      while (lab.tick < entry.tick) lab.step();
      if (!lab.apply(entry.action)) throw Error('Invalid collapse lab sequence');
    }
    while (lab.tick < data.tick) lab.step();
    return lab;
  }
}
