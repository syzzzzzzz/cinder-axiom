import { SimulationEngine } from '../core/SimulationEngine';
import type { GridWorld } from '../core/GridWorld';
import * as M from '../core/materials';
import type { LightField } from '../render/LightField';
import { PUZZLE_LEVELS } from './PuzzleLevels';
import { PuzzleEntities } from './PuzzleEntities';
import type { PuzzleLevel, PuzzleSetup, PuzzleStatus, PuzzleTool, Quotas } from './PuzzleTypes';

const lanes = [
  'mat',
  'flags',
  'burn',
  'charge',
  'life',
  'moisture',
  'acidStrength',
  'flowDir',
  'temp',
  'tempFraction',
  'phaseHeat',
  'colorRGBA',
  'lightMetaRGBA',
  'bgColorRGBA',
] as const;
function snapshot(w: GridWorld) {
  return lanes.map((k) => w[k].slice());
}
const liquids = { WATER: M.WATER, OIL: M.OIL, ACID: M.ACID } as const;
export class PuzzleManager {
  readonly sim: SimulationEngine;
  level!: PuzzleLevel;
  status: PuzzleStatus = 'planning';
  remaining: Quotas = {};
  elapsed = 0;
  private placed = new Map<number, 'WATER' | 'OIL' | 'ACID'>();
  erasePlaced(x: number, y: number, radius: number) {
    if (this.status !== 'planning' || this.elapsed) return;
    const s = this.sim, w = s.world;
    for (let j=-radius;j<=radius;j++) for (let k=-radius;k<=radius;k++) {
      if (j*j+k*k>radius*radius || x+k<0 || x+k>=w.width || y+j<0 || y+j>=w.height) continue;
      const i=(y+j)*w.width+x+k, tag=this.placed.get(i);
      if (!tag || w.mat[i]!==liquids[tag]) continue;
      this.placed.delete(i); w.set(x+k,y+j,M.AIR); s.dirty.paint(x+k,y+j); s.changed=true;
      this.remaining[tag]=(this.remaining[tag]??0)+1;
    }
  }
  private initial?: ReturnType<typeof snapshot>;
  private setup?: PuzzleSetup;
  entities?: PuzzleEntities;
  constructor(sim?: SimulationEngine) {
    this.sim = sim ?? new SimulationEngine();
  }
  get sensors() {
    return this.entities?.sensors ?? [];
  }
  get stars() {
    if (this.status !== 'won') return 0;
    const left = Object.values(this.remaining).reduce((a, b) => a + b, 0),
      total = Object.values(this.level.quota).reduce((a, b) => a + b, 0);
    return left >= total * 0.25 ? 3 : left > 0 ? 2 : 1;
  }
  load(index: number) {
    const level = PUZZLE_LEVELS.find((l) => l.id === index);
    if (!level) throw new RangeError('Unknown puzzle ' + index);
    this.loadLevel(level);
  }
  loadLevel(level: PuzzleLevel) {
    this.dispose();
    this.level = level;
    this.sim.resize(M.W, M.H);
    // These authored solution timelines predate gas kinetics and pressure damage. Pin their scenario rules.
    this.sim.atmosphere.enabled = false;
    this.setup = level.build(this.sim.world);
    this.initial = snapshot(this.sim.world);
    this.reset();
  }
  dispose() {
    this.entities?.dispose();
    this.entities = undefined;
  }
  release() {
    this.dispose();
    this.initial = undefined;
    this.setup = undefined;
    this.remaining = {};
    this.elapsed = 0;
    this.status = 'planning';
  }
  reset() {
    const initial = this.initial,
      setup = this.setup;
    if (!initial || !setup) return;
    this.dispose();
    const sim = this.sim;
    sim.clear();
    sim.ticks = 0;
    sim.dispersion = 5;
    sim.explosions.radiusScale = sim.explosions.velocityScale = 1;
    const w = sim.world;
    lanes.forEach((k, i) => w[k].set(initial[i]));
    sim.setActiveWindow(0, 0, w.width - 1, w.height - 1);
    sim.dirty.curr.rect(0, 0, w.width - 1, w.height - 1);
    this.placed.clear();
    this.remaining = { ...this.level.quota };
    this.status = 'planning';
    this.elapsed = 0;
    this.entities = new PuzzleEntities(sim, structuredClone(setup));
    sim.changed = true;
  }
  start() {
    if (this.entities && this.status === 'planning') this.status = 'running';
  }
  pause() {
    if (this.status === 'running') this.status = 'planning';
  }
  step() {
    if (this.status !== 'running' || !this.entities) return;
    this.sim.step();
    this.elapsed++;
    this.entities.step();
    if (this.entities.won) this.status = 'won';
    else if (this.entities.failed || this.elapsed >= 2000) this.status = 'failed';
  }
  draw(ctx: CanvasRenderingContext2D) {
    this.entities?.draw(ctx);
  }
  light(field: LightField) {
    this.entities?.light(field);
  }
  toolLine(tool: PuzzleTool, x1: number, y1: number, x2 = x1, y2 = y1, radius = 0) {
    const budget = this.remaining[tool] ?? 0;
    if (
      !this.entities ||
      !budget ||
      this.status === 'failed' ||
      this.status === 'won' ||
      ![x1, y1, x2, y2, radius].every(Number.isFinite)
    )
      return 0;
    const sim = this.sim,
      w = sim.world;
    let x = Math.round(x1),
      y = Math.round(y1);
    x2 = Math.round(x2);
    y2 = Math.round(y2);
    // Input is in logical viewport pixels. Reject off-board segments before walking them.
    if ([x, x2].some((v) => v < 0 || v >= w.width) || [y, y2].some((v) => v < 0 || v >= w.height))
      return 0;
    const r = Math.min(32, Math.max(0, Math.floor(radius))),
      dx = Math.abs(x2 - x),
      dy = -Math.abs(y2 - y),
      sx = x < x2 ? 1 : -1,
      sy = y < y2 ? 1 : -1;
    const liquid = tool === 'WATER' || tool === 'OIL' || tool === 'ACID';
    let err = dx + dy,
      spent = 0;
    const dab = (a: number, b: number) => {
      if (
        a < 0 ||
        a >= w.width ||
        b < 0 ||
        b >= w.height ||
        this.sensors.some((s) => a >= s.x && a < s.x + s.w && b >= s.y && b < s.y + s.h)
      )
        return false;
      const i = b * w.width + a,
        m = w.mat[i];
      if (liquid) {
        if (m !== M.AIR) return false;
        w.set(a, b, liquids[tool]);
        if (!this.elapsed) this.placed.set(i, tool);
      } else if (tool === 'ARC') {
        if (!M.conducts(m) || w.flags[i] & M.ELECTRIC) return false;
        sim.chemistry.energize(i, sim.ticks + 1);
      } else if (tool === 'SPARK') {
        if (m === M.AIR) w.set(a, b, M.FIRE);
        else if (m === M.ICE) {
          if (w.temp[i] >= 750) return false;
          w.temp[i] = 750;
        } else if (M.ignition[m] && !(w.flags[i] & M.BURNING)) {
          // A paid spark deposits a real, local heat dose rather than flagging cold fuel.
          sim.thermal.depositEnergy(a, b, 1180);
          if (w.temp[i] >= M.autoIgnitionTemp[m]) sim.chemistry.ignite(i);
        }
        else return false;
      } else if (tool === 'MINI_BOMB') {
        sim.explodeFromSpell(a, b, 16, 7);
      } else return false;
      sim.dirty.paint(a, b);
      sim.changed = true;
      spent++;
      return true;
    };
    line: while (true) {
      // Discrete tools target the cursor centre first, not the edge of its brush.
      if (!liquid && dab(x, y)) break;
      for (let j = -r; j <= r; j++)
        for (let k = -r; k <= r; k++)
          if (j * j + k * k <= r * r && dab(x + k, y + j) && (spent >= budget || !liquid)) break line;
      if (x === x2 && y === y2) break;
      const e = 2 * err;
      if (e >= dy) {
        err += dy;
        x += sx;
      }
      if (e <= dx) {
        err += dx;
        y += sy;
      }
    }
    this.remaining[tool] = budget - spent;
    return spent;
  }
}
