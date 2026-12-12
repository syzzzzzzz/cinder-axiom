import { HydraulicSolve } from './HydraulicSolve';
import type { GridWorld } from '../core/GridWorld';
import type { DirtyChunkManager } from '../core/DirtyChunkManager';
import { AIR, density, LIQUID, MOVED, phase } from '../core/materials';

const fields = new WeakMap<GridWorld, HydrostaticPressure>();

export function hydrostaticFor(world: GridWorld) {
  return fields.get(world);
}

/** Opt-in pressure model. Pressure is rebuilt from fine connectivity on each enabled tick. */
export function setHydrostatic(world: GridWorld, enabled: boolean) {
  if (!enabled) {
    fields.delete(world);
    return undefined;
  }
  const field = fields.get(world) ?? new HydrostaticPressure(world);
  fields.set(world, field);
  return field;
}

/**
 * Quasi-static gauge pressure (g=1; units of water-pixel head, not Pa).
 * Each 4x4 control volume stores pressure at its bottom face. Flood the highest
 * exposed hydraulic head down connected columns, across and back up the pipe.
 * Exact pixel face connectivity restricts coarse flux even at one-pixel seals.
 * Restrict discharge to one quantum per network per tick: CA handles local runout.
 * Sealed, fully filled vessels have no atmospheric datum and are not pumped.
 */
export class HydrostaticPressure {
  private readonly pitch: number;
  private readonly owner: Int32Array;
  private readonly pressure: Float64Array;
  private readonly parent: Int32Array;
  private readonly network: Int32Array;
  private readonly queue: Int32Array;
  private readonly dynamic: HydraulicSolve;
  private end = 0;
  transfers = 0;

  constructor(private readonly w: GridWorld) {
    this.pitch = Math.ceil(w.width / 4);
    this.dynamic = new HydraulicSolve(w.width, w.height);
    const tiles = this.pitch * Math.ceil(w.height / 4);
    this.owner = new Int32Array(tiles);
    this.pressure = new Float64Array(tiles);
    this.parent = new Int32Array(w.mat.length);
    this.network = new Int32Array(w.mat.length);
    this.queue = new Int32Array(w.mat.length);
  }

  get backend() { return this.dynamic.backend; }
  get pressureSweeps() { return this.dynamic.sweeps; }

  private bottom(y: number) { return (y | 3) + 1; }

  private visit(i: number, from: number, root: number, m: number) {
    if (this.network[i] || this.w.mat[i] !== m) return;
    const width = this.w.width;
    const x = i % width, y = (i / width) | 0;
    if (this.w.isBedrock(x, y)) return;
    const tile = (y >> 2) * this.pitch + (x >> 2);
    if (!this.owner[tile]) {
      this.owner[tile] = root;
      this.pressure[tile] = density[m] * (this.bottom(y) - ((root / width) | 0));
    }
    this.network[i] = root;
    this.parent[i] = from;
    this.queue[this.end++] = i;
  }

  private sample(i: number, y: number, rho: number) {
    const root = this.network[i];
    if (!root) return 0;
    const tile = (y >> 2) * this.pitch + ((i % this.w.width) >> 2);
    // Split cut cells analytically when two fluids/networks occupy one tile.
    const bottom = this.bottom(y);
    const p = this.owner[tile] === root ? this.pressure[tile]
      : rho * (bottom - ((root / this.w.width) | 0));
    return Math.max(0, p - rho * (bottom - y));
  }

  pressureAt(x: number, y: number) {
    if (!(x >= 0 && y >= 0 && x < this.w.width && y < this.w.height)) return 0;
    const i = Math.floor(y) * this.w.width + Math.floor(x);
    return this.sample(i, Math.floor(y), density[this.w.mat[i]]);
  }

  step(dirty: DirtyChunkManager) {
    const { mat, width } = this.w;
    this.owner.fill(0);
    this.network.fill(0);
    this.transfers = this.dynamic.sweeps = 0;
    // Top-down multi-source ordering ensures each network starts at its highest free face.
    for (let i = width; i < mat.length; i++) {
      const m = mat[i];
      if (phase[m] !== LIQUID || this.network[i] || mat[i - width] !== AIR) continue;
      this.end = 0;
      this.visit(i, -1, i, m);
      let outlet = -1, excess = density[m] * 1.5;
      for (let j = 0; j < this.end; j++) {
        const a = this.queue[j], x = a % width, y = (a / width) | 0;
        if (a >= width && mat[a - width] === AIR && !this.w.isBedrock(x, y - 1)) {
          const p = this.sample(a, y, density[m]);
          if (p > excess) { outlet = a; excess = p; }
        }
        if (a + width < mat.length) this.visit(a + width, a, i, m);
        if (x) this.visit(a - 1, a, i, m);
        if (x + 1 < width) this.visit(a + 1, a, i, m);
        if (a >= width) this.visit(a - width, a, i, m);
      }
      if (outlet >= 0 && this.dynamic.discharge(this.network, this.queue, this.end, i, outlet, excess)) {
        this.discharge(outlet, dirty);
      }
    }
    return this.transfers;
  }

  snapshotPressure() {
    const packet = new Uint8Array(12 + 12 * this.owner.length + 4 * this.network.length);
    const v = new DataView(packet.buffer);
    v.setUint32(0, this.owner.length, true);
    v.setUint32(4, this.network.length, true);
    v.setUint32(8, this.transfers, true);
    let at = 12;
    for (const i of this.owner) { v.setInt32(at, i, true); at += 4; }
    for (const p of this.pressure) { v.setFloat64(at, p, true); at += 8; }
    for (const i of this.network) { v.setInt32(at, i, true); at += 4; }
    return packet;
  }

  restorePressure(bytes: Uint8Array) {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const need = (ok: boolean) => { if (!ok) throw new RangeError('PHS3: invalid hydraulic state'); };
    const n = this.network.length, tiles = this.owner.length;
    need(bytes.length === 12 + 12 * tiles + 4 * n);
    need(v.getUint32(0, true) === tiles && v.getUint32(4, true) === n);
    this.transfers = v.getUint32(8, true);
    need(this.transfers <= n);
    let at = 12;
    const lane = (output: Int32Array) => {
      for (let i = 0; i < output.length; i++, at += 4) {
        const value = v.getInt32(at, true);
        need(value >= 0 && value < n);
        output[i] = value;
      }
    };
    lane(this.owner);
    for (let i = 0; i < tiles; i++, at += 8) {
      const p = v.getFloat64(at, true);
      need(Number.isFinite(p) && p >= 0);
      this.pressure[i] = p;
    }
    lane(this.network);
  }

  private discharge(outlet: number, dirty: DirtyChunkManager) {
    const w = this.w, width = w.width;
    let air = outlet - width;
    this.network[air] = this.network[outlet];
    // Every liquid packet moves exactly one face, including its thermal, optical
    // and chemistry lanes. Only the empty sentinel travels the entire path.
    for (let i = outlet; i !== -1; i = this.parent[i]) {
      w.swap(i, air);
      w.flags[air] |= MOVED;
      dirty.touchMove(i % width, (i / width) | 0, air % width, (air / width) | 0);
      air = i;
    }
    this.network[air] = 0;
    this.transfers++;
  }
}
