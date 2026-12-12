import type { GridWorld } from './GridWorld';
import type { Rects } from './DirtyChunkManager';
import { AIR } from './materials';

export const CLIMATE_EPS = 0.25;
const period = 32;
const gains = Float64Array.from({ length: 1025 }, (_, n) => 1 - Math.pow(0.996, n));

/** Stagger reservoir-only work, never the paired conduction stencil for a real input.
 * Pay deferred AIR exchange before computing either side of a face. Closed form
 * matches repeated 0.004 relaxation for stationary gas, with no boosted conduction dt.
 */
export class ClimateCadence {
  private last: Uint32Array;
  private previous: Float32Array;
  private tick = 0;
  constructor(private readonly w: GridWorld) {
    this.last = new Uint32Array(w.size);
    this.previous = new Float32Array(w.size);
    // A swap transports gas and its heat; settle the old location before moving it.
    w.settleClimate = i => this.settle(i, this.tick);
    w.resetClimateAge = i => { this.last[i] = this.tick; this.previous[i] = w.temp[i] + w.tempFraction[i]; };
  }
  shareLedger(last: Uint32Array, previous: Float32Array) {
    if (this.last === last && this.previous === previous) return 0;
    last.set(this.last); previous.set(this.previous);
    this.last = last; this.previous = previous;
    return last.byteLength + previous.byteLength;
  }
  get phaseTick() { return this.tick; }
  advance(r: Rects, left: number, top: number, right: number, bottom: number) {
    ++this.tick;
    // A one-cell halo includes periodic cross-tile faces; never mark CA or wind dirty merely for polling.
    for (let y = top >> 4; y <= bottom >> 4; y++) {
      const start = left >> 4;
      const offset = (this.tick - 1 - 7*y - start) & (period - 1);
      for (let x = start + offset; x <= right >> 4; x += period) {
        r.rect(Math.max(left, 16*x-1), Math.max(top, 16*y-1), Math.min(right, 16*x+16), Math.min(bottom, 16*y+16));
      }
    }
  }
  /** Settle through the last completed tick, not the upcoming tick's new forcing. */
  preflight(r: Rects, cx0: number, cy0: number, cx1: number, cy1: number) {
    const w = this.w;
    for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
      const c = cy*r.cx+cx, x1 = r.x1[c];
      if (x1 < 0) continue;
      for (let y = r.y0[c]; y <= r.y1[c]; y++) {
        const row = y*w.width, end = row+x1;
        for (let i = row+r.x0[c]; i <= end; i++)
          if (w.mat[i] === AIR && this.last[i]+1 !== this.tick) this.settle(i, this.tick-1);
      }
    }
  }
  private settle(i: number, until: number) {
    const w = this.w, g = w.depthGradient;
    if (!g || w.mat[i] !== AIR || this.last[i] >= until) return;
    const age = until-this.last[i], t = w.temp[i]+w.tempFraction[i];
    // Unmediated spell/fixture writes are fresh, not a temperature from 'age' ticks ago.
    // For additive edits apply historical forcing to the last observed gas, not the new heat.
    const old = this.last[i] ? this.previous[i] : t;
    const gain = age < gains.length ? gains[age] : 1-Math.pow(0.996, age);
    const gap = g.temperature[Math.floor(i/w.width)]-old;
    if (Math.abs(gap) < CLIMATE_EPS) {
      this.previous[i] = t;
      this.last[i] = until;
      return;
    }
    // Stop on entering the same dead band as the one-tick update, not at ambient.
    const paid = Math.min(Math.abs(gap)*gain, Math.abs(gap)-CLIMATE_EPS*0.996);
    const target = Math.max(-32768, Math.min(32767, t+Math.sign(gap)*paid));
    w.temp[i] = Math.round(target);
    w.tempFraction[i] = target-w.temp[i];
    this.previous[i] = target;
    this.last[i] = until;
  }
  record(i: number, t: number) { this.last[i] = this.tick; this.previous[i] = t; }
}
