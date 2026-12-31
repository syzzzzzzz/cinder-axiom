import type { GridWorld } from '../core/GridWorld';
import type { DirtyChunkManager } from '../core/DirtyChunkManager';
import * as M from '../core/materials';
import type { AirflowField } from './AirflowField';
import type { ParticlePool } from './ParticlePool';
import type { AtmosphereRooms } from './AtmosphereRooms';

interface WeakFace {
  x: number;
  y: number;
  dx: number;
  dy: number;
  thick: number;
  score: number;
}

/** Vapor production loads only closed components. A vent/condensation unloads them; no timed scripted break. */
export class SteamPressure {
  private readonly load: Float32Array;
  private readonly previous: Float32Array;
  private readonly incoming: Float32Array;
  private readonly duration: Uint16Array;
  private readonly clock: Uint16Array;
  private readonly mass: Float64Array;
  private readonly busy: Uint8Array;
  private ox = -1;
  private oy = -1;
  active = false;
  breaks = 0;
  peak = 0;
  lastBreak: WeakFace | null = null;
  constructor(
    private readonly w: GridWorld,
    private readonly g: AirflowField,
    private readonly rooms: AtmosphereRooms,
    private readonly particles: ParticlePool,
    private readonly dirty: DirtyChunkManager,
  ) {
    const n = g.width * g.height;
    this.load = new Float32Array(n);
    this.previous = new Float32Array(n);
    this.incoming = new Float32Array(n);
    this.duration = new Uint16Array(n);
    this.clock = new Uint16Array(n + 1);
    this.mass = new Float64Array(n + 1);
    this.busy = new Uint8Array(n + 1);
  }
  clear() {
    this.load.fill(0);
    this.incoming.fill(0);
    this.duration.fill(0);
    this.active = false;
    this.peak = this.breaks = 0;
    this.lastBreak = null;
  }
  private index(x: number, y: number) {
    const g = this.g,
      cx = (x - g.originX) >> 2,
      cy = (y - g.originY) >> 2;
    return cx >= 0 && cx < g.width && cy >= 0 && cy < g.height ? cx + cy * g.width : -1;
  }
  // Small normal flames in open air do not need to start a full pressure pass.
  combustion(x: number, y: number, amount: number) {
    const i = this.index(x,y), component = i < 0 ? 0 : this.rooms.label[i];
    if (component && !this.rooms.open[component]) this.phase(x,y,amount);
  }
  phase(x: number, y: number, amount: number) {
    const i = this.index(x, y);
    if (i < 0) return;
    this.syncOrigin();
    const p = this.w.depthGradient?.pressure[Math.floor(y)] ?? 1;
    this.incoming[i] += amount * (1 + 0.18 * (p - 1));
    this.active = true;
  }
  private syncOrigin() {
    if (this.ox === this.g.originX && this.oy === this.g.originY) return;
    const dx = (this.g.originX - this.ox) >> 2,
      dy = (this.g.originY - this.oy) >> 2;
    for (const lane of [this.load, this.incoming, this.duration]) {
      const g = this.g;
      this.previous.set(lane);
      for (let y = 0; y < g.height; y++)
        for (let x = 0; x < g.width; x++) {
          const a = x + dx,
            b = y + dy;
          lane[y * g.width + x] =
            a < 0 || b < 0 || a >= g.width || b >= g.height ? 0 : this.previous[b * g.width + a];
        }
    }
    this.ox = this.g.originX;
    this.oy = this.g.originY;
  }
  step() {
    if (!this.active) return;
    this.syncOrigin();
    const { label, open, size } = this.rooms,
      g = this.g;
    this.mass.fill(0);
    this.clock.fill(0);
    this.busy.fill(0);
    for (let i = 0; i < label.length; i++) {
      const id = label[i];
      if (id && !open[id]) {
        this.mass[id] += this.load[i] * 0.99 + this.incoming[i] * 1.6;
        this.clock[id] = Math.max(this.clock[id], this.duration[i]);
      }
      this.incoming[i] = 0;
    }
    this.active = false;
    for (let i = 0; i < label.length; i++) {
      const id = label[i];
      const p = id && this.busy[id] !== 1 ? Math.max(0, this.mass[id] / size[id]) : 0;
      this.load[i] = p > 0.005 ? p : 0;
      this.duration[i] = p > 0.5 ? Math.min(65535, this.clock[id] + 1) : 0;
      if (!this.load[i]) continue;
      this.active = true;
      this.peak = Math.max(this.peak, p);
      this.w.chunks?.wakePixel(g.originX + (i % g.width) * 4, g.originY + ((i / g.width) | 0) * 4);
      g.pulse[i] = Math.max(g.pulse[i], Math.min(20, p));
      if (this.duration[i] < 5 || this.busy[id]) continue;
      this.busy[id] = 1;
      const weak = this.weakest(id);
      if (!weak || p < weak.score * 0.18) {
        this.busy[id] = 2;
        continue;
      }
      this.release(weak);
      this.breaks++;
      this.w.observations.event('steamBreach', weak.y * this.w.width + weak.x, M.STEAM);
      this.lastBreak = weak;
      for (let j = 0; j <= i; j++) if (label[j] === id) this.load[j] = this.duration[j] = 0;
    }
  }
  private weakest(id: number) {
    const g = this.g,
      w = this.w;
    let best: WeakFace | null = null;
    for (let i = 0; i < this.rooms.label.length; i++) {
      if (this.rooms.label[i] !== id) continue;
      const px = g.originX + (i % g.width) * 4 + 2,
        py = g.originY + Math.floor(i / g.width) * 4 + 2;
      for (let k = 0; k < 4; k++) {
        const dx = k === 0 ? -1 : k === 1 ? 1 : 0,
          dy = k === 2 ? -1 : k === 3 ? 1 : 0;
        if (!g.solidMask[i + dx + dy * g.width]) continue;
        let start = 0,
          thick = 0,
          strength = 0;
        for (let d = 1; d <= 12; d++) {
          const x = px + dx * d,
            y = py + dy * d;
          if (x < 0 || y < 0 || x >= w.width || y >= w.height) break;
          const m = w.mat[x + y * w.width];
          if (m === M.WOOD || m === M.ICE || m === M.STONE) {
            if (!start) start = d;
            thick++;
            strength += m === M.STONE ? 1.8 : m === M.ICE ? 1.05 : 1;
            if (thick > 5) break;
          } else if (m !== M.AIR && M.phase[m] !== M.GAS) break;
          else if (thick) {
            const target = this.index(x, y);
            if (
              thick <= 5 &&
              target >= 0 &&
              this.rooms.label[target] !== id &&
              (!best || strength < best.score)
            )
              best = { x: px + dx * start, y: py + dy * start, dx, dy, thick, score: strength };
            break;
          }
        }
      }
    }
    return best;
  }
  private release(f: WeakFace) {
    const w = this.w;
    for (let z = -2; z <= 2; z++)
      for (let d = 0; d < f.thick; d++) {
        const x = f.x + f.dx * d + f.dy * z,
          y = f.y + f.dy * d + f.dx * z;
        if (x < 0 || x >= w.width || y < 0 || y >= w.height) continue;
        const i = y * w.width + x,
          m = w.mat[i];
        if (m !== M.STONE && m !== M.WOOD && m !== M.ICE) continue;
        this.particles.lift(i, f.dx * 4 + f.dy * z * 0.25, f.dy * 4 + f.dx * z * 0.25);
        this.dirty.paint(x, y);
      }
    const x = f.x - f.dx,
      y = f.y - f.dy;
    const boost = 1 + 0.2 * ((w.depthGradient?.pressure[f.y] ?? 1) - 1);
    this.g.impulse(x, y, 8, boost);
    this.g.wake(x, y, 6 * boost * f.dx, 6 * boost * f.dy);
  }
}
