import { GridWorld } from '../core/GridWorld';
import * as M from '../core/materials';
import type { ThermalObserver } from '../core/PhysicalObservations';

/** Samples are world coordinates; only heat actually crossing the cold metal face counts. */
export class ThermalWitness implements ThermalObserver {
  private readonly walls = new Map<number, { base: number; credited: number; m: number; end: number }>();
  private wallDone = false;
  private swingDone = false;
  // A single signed stamp per pixel avoids mistaking two stationary neighbouring hot/cold materials for a swing.
  private readonly extreme: Int32Array;
  private pending = -1;
  constructor(private w: GridWorld, private emit: (id: 'T01' | 'T02' | 'T10', cell: number) => boolean) {
    this.extreme = new Int32Array(w.size);
  }
  reset() {
    this.extreme.fill(0);
    this.pending = -1;
    this.walls.clear();
    this.swingDone = this.wallDone = false;
  }
  beforeIgnition(i: number, m: number) {
    this.pending = (m === M.GUNPOWDER || m === M.OIL || m === M.ETHER) && this.isolated(i) ? i : -1;
  }
  afterIgnition(i: number) {
    if (this.pending === i && (this.w.flags[i] & M.BURNING)) this.emit('T02',i);
    this.pending = -1;
  }
  sample(i: number, t: number, tick: number) {
    if (this.swingDone || (t <= 300 && t >= -30)) return;
    const s = this.extreme[i], hot = t > 300;
    if (s && ((s>0) !== hot) && tick+1-Math.abs(s) <= 120) {
      this.swingDone = this.emit('T10',i);
    }
    this.extreme[i] = (hot ? 1 : -1)*(tick+1);
  }
  flux(a: number, b: number, face: number) {
    if (this.wallDone) return;
    const w = this.w, src = face>0 ? b : a, dst = face>0 ? a : b, step = src-dst;
    if (w.mat[src] !== M.METAL || w.mat[dst] === M.METAL) return;
    const horizontal = Math.abs(step) === 1, row = Math.floor(dst/w.width);
    let j = src, width = 0;
    while (j >= 0 && j < w.size && (!horizontal || Math.floor(j/w.width) === row) && w.mat[j] === M.METAL) {
      if (w.temp[j]+1 < w.temp[j-step]) return;
      width++; j += step;
    }
    if (width < 6 || j < 0 || j >= w.size || (horizontal && Math.floor(j/w.width) !== row)) return;
    if (w.temp[j] <= w.temp[j-step]) return;
    const key = dst*4 + (step===1 ? 0 : step===-1 ? 1 : step>0 ? 2 : 3);
    let r = this.walls.get(key);
    if (!r || r.m !== w.mat[dst] || r.end !== j) {
      if (!r && this.walls.size >= 1024) return;
      r = {base:w.temp[dst]+w.tempFraction[dst], credited:0, m:w.mat[dst], end:j};
      this.walls.set(key,r);
    }
    r.credited += Math.abs(face) / M.heatCapacity[r.m];
    if (r.credited > 120 && w.temp[dst]+w.tempFraction[dst]-r.base > 120) {
      this.wallDone = this.emit('T01',dst);
      if (this.wallDone) this.walls.clear();
    }
  }
  isolated(i: number) {
    const w = this.w, x = i%w.width, y = Math.floor(i/w.width);
    for (let yy=Math.max(0,y-1); yy<=Math.min(w.height-1,y+1); yy++)
      for (let xx=Math.max(0,x-1); xx<=Math.min(w.width-1,x+1); xx++) {
        const j=yy*w.width+xx;
        if (w.mat[j]===M.FIRE || w.mat[j]===M.SPARK || (w.flags[j] & (M.BURNING|M.ELECTRIC))) return false;
      }
    return true;
  }
}
