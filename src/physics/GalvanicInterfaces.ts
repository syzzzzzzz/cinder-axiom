import type { GridWorld } from '../core/GridWorld';
import { properties } from '../core/materials';
import type { ElectricField } from './ElectricField';

const conductors = properties.filter(p => p.sigma > 0 && p.electrodePotential !== null);
const phase = Uint8Array.from(properties, p => !p.sigma ? 0 : p.electrolyteClass === 'NONE' ? 1 : 2);
const terminal = Uint8Array.from(properties, p => Number(p.fieldSource === 'VOLTAGE' || p.fieldSource === 'GROUND'));

class Band {
  low = Infinity;
  high = -Infinity;
  add(value: number) {
    this.low = Math.min(this.low, value);
    this.high = Math.max(this.high, value);
  }
}

/**
 * One label per ion pool and one per electron path. Two different potentials on the
 * same pool give open-circuit voltage; only a shared dry path closes a passive cell.
 * Keep externally driven networks separate, even if the source touches only the bath.
 */
export class GalvanicInterfaces {
  private last?: ElectricField;
  private previous?: Uint8Array;
  private closed = false;
  private labels?: Int32Array;
  private queue?: Int32Array;
  private readonly anodes = new Set<number>();
  private readonly width: number;
  private readonly size: number;

  constructor(private readonly world: GridWorld) {
    this.width = world.width;
    this.size = world.size;
  }

  private neighbor(i: number, side: number) {
    const w = this.width;
    if (side === 0) return i % w === 0 ? -1 : i - 1;
    if (side === 1) return i % w === w - 1 ? -1 : i + 1;
    if (side === 2) return i - w;
    return i + w;
  }

  private key(a: number, b: number) {
    return Math.min(a, b) * 2 + Number(Math.abs(a - b) === this.width);
  }

  anodeAt(electrode: number, electrolyte: number) {
    const mat = this.world.mat;
    const d = Math.abs(electrode - electrolyte);
    return (d === this.width || d === 1 && Math.floor(electrode / this.width) === Math.floor(electrolyte / this.width))
      && phase[mat[electrode]] === 1 && phase[mat[electrolyte]] === 2
      && this.anodes.has(this.key(electrode, electrolyte));
  }

  private possible() {
    const mat = this.world.mat;
    let first: number | null = null;
    for (const p of conductors) {
      if (!mat.includes(p.id)) continue;
      if (first !== null && p.electrodePotential !== first) return true;
      first = p.electrodePotential;
    }
    return false;
  }

  invalidate() { this.last = undefined; }

  /** This operator owns the field's electrochemical jump plane, including after restore. */
  prepare(electric: ElectricField) {
    const mat = this.world.mat;
    if (this.last === electric && this.previous) {
      let i = 0;
      for (; i < this.size; i++) {
        const a = this.previous[i], b = mat[i];
        if (a !== b && (phase[a] || phase[b])) break;
      }
      if (i === this.size) return this.closed;
    }
    this.invalidate();
    this.anodes.clear();
    electric.clearFaceEmfs();
    if (!this.possible()) return false;
    const labels = this.labels ??= new Int32Array(this.size);
    const queue = this.queue ??= new Int32Array(this.size);
    labels.fill(0);
    let active = false;
    for (const p of conductors) {
      for (let i = mat.indexOf(p.id); i >= 0; i = mat.indexOf(p.id, i + 1)) {
        if (labels[i]) continue;
        // First find the entire conductive island; negative labels are temporary.
        let n = 1, driven = false, mixed = false;
        queue[0] = i;
        labels[i] = -1;
        for (let k = 0; k < n; k++) {
          const a = queue[k], m = mat[a];
          if (terminal[m]) driven = true;
          const e = properties[m].electrodePotential;
          if (e !== null && e !== p.electrodePotential) mixed = true;
          for (let side = 0; side < 4; side++) {
            const b = this.neighbor(a, side);
            if (!phase[mat[b]] || labels[b]) continue;
            labels[b] = -1;
            queue[n++] = b;
          }
        }
        if (mixed && !driven && this.island(electric, labels, queue, n)) active = true;
      }
    }
    this.previous ??= new Uint8Array(this.size);
    this.previous.set(mat);
    this.last = electric;
    this.closed = active;
    return active;
  }

  private island(electric: ElectricField, labels: Int32Array, queue: Int32Array, n: number) {
    const mat = this.world.mat;
    const pools = new Map<number, Band>(), pairs = new Map<number, Band>();
    const pending: number[] = [];
    // Disjoint floods stop at every metal/electrolyte interface, including a single pixel.
    for (let k = 0; k < n; k++) {
      const i = queue[k];
      if (labels[i] !== -1) continue;
      labels[i] = i + 1;
      pending.push(i);
      while (pending.length) {
        const a = pending.pop()!;
        for (let side = 0; side < 4; side++) {
          const b = this.neighbor(a, side);
          if (labels[b] !== -1 || phase[mat[b]] !== phase[mat[a]]) continue;
          labels[b] = i + 1;
          pending.push(b);
        }
      }
    }

    let closed = false;
    for (let pass = 0; pass < 2; pass++) for (let k = 0; k < n; k++) {
      const a = queue[k], potential = properties[mat[a]].electrodePotential;
      if (potential === null) continue;
      for (let side = 0; side < 4; side++) {
        const b = this.neighbor(a, side);
        if (phase[mat[b]] !== 2) continue;
        const wet = labels[b], pair = labels[a] * (this.size + 1) + wet;
        if (!pass) {
          if (!pools.has(wet)) pools.set(wet, new Band());
          if (!pairs.has(pair)) pairs.set(pair, new Band());
          pools.get(wet)!.add(potential);
          pairs.get(pair)!.add(potential);
          continue;
        }
        const pool = pools.get(wet)!, band = pairs.get(pair)!;
        if (pool.low === pool.high) continue;
        // J_ab = g_ab(Va - Vb - E°). The two half-cell resistances in g_ab
        // are retained. The signed jumps around the loop sum to Ecathode − Eanode.
        const i = Math.min(a, b);
        electric.setFaceEmf(i % this.width, Math.floor(i / this.width), side < 2 ? 'x' : 'y',
          a < b ? -potential : potential);
        if (band.low === band.high) continue;
        closed = true;
        if (potential < band.high) this.anodes.add(this.key(a, b));
      }
    }
    return closed;
  }
}
