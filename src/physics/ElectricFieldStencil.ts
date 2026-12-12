import { CoarsePoisson } from './CoarsePoisson';

/** A component-local correction on the conductive pixels only. Packed index 0 is insulation. */
export class ElectricFieldStencil {
  readonly coarse: CoarsePoisson;
  readonly tile: Int32Array;
  private readonly slots: Int32Array;
  voltage: Float64Array;
  sigma: Float64Array;
  fixed: Uint8Array;
  ix: Float64Array;
  iy: Float64Array;
  heat: Float64Array;
  private readonly row: Int32Array;
  private readonly edge: Float64Array;
  private readonly r: Float64Array;
  private readonly dir: Float64Array;
  private readonly ad: Float64Array;
  private readonly inv: Float64Array;
  sweeps = 0;
  residual = 0;

  constructor(readonly count: number, width: number, height: number,
    private readonly pixels: Int32Array, private readonly index: Int32Array, module?: WebAssembly.Module | null) {
    this.coarse = new CoarsePoisson(Math.ceil(width / 4), Math.ceil(height / 4), module);
    const n = count + 1;
    this.tile = new Int32Array(n);
    this.slots = new Int32Array(this.coarse.status.length);
    this.voltage = new Float64Array(n);
    this.sigma = new Float64Array(n);
    this.fixed = new Uint8Array(n);
    this.ix = new Float64Array(n);
    this.iy = new Float64Array(n);
    this.heat = new Float64Array(n);
    this.row = new Int32Array(n * 4);
    this.edge = new Float64Array(n * 4);
    this.r = new Float64Array(n);
    this.dir = new Float64Array(n);
    this.ad = new Float64Array(n);
    this.inv = new Float64Array(n);
  }

  /** Fixed terminal voltages are Dirichlet data. Neumann islands have a gauge, not a virtual load. */
  assemble(width: number, n: number, jump: ReadonlyMap<number, number>) {
    const { coarse: p, index, voltage: v, sigma, pixels, fixed, row, edge, tile, slots } = this;
    p.reset();
    slots.fill(0);
    this.r.fill(0, 0, n + 1);
    this.heat.fill(0, 0, n + 1);
    for (let k = 1; k <= n; k++) {
      const i = pixels[k], x = i % width, y = Math.floor(i / width);
      const t = tile[k] = (x >> 2) + (y >> 2) * p.nx;
      if (fixed[k]) {
        p.status[t] = 2;
        p.potential[t] += v[k];
        slots[t]++;
      } else if (!p.status[t]) p.status[t] = 1;
      const b = k * 4;
      row[b] = x ? index[i - 1] : 0;
      row[b + 1] = x + 1 < width ? index[i + 1] : 0;
      row[b + 2] = y ? index[i - width] : 0;
      row[b + 3] = i + width < index.length ? index[i + width] : 0;
      let diagonal = 0;
      for (let j = b; j < b + 4; j++) {
        const a = row[j];
        const g = edge[j] = a ? 2 * sigma[k] * sigma[a] / (sigma[k] + sigma[a]) : 0;
        diagonal += g;
        // Coarse faces are parallel fine paths; series halves are harmonically averaged.
        if (j === b + 1 && (x & 3) === 3) p.kx[t] += g / 4;
        if (j === b + 3 && (y & 3) === 3) p.ky[t] += g / 4;
        if (a && jump.size && (j & 1)) {
          const flux = g * (jump.get(2 * i + ((j & 2) >> 1)) ?? 0);
          this.r[k] -= flux;
          this.r[a] += flux;
        }
      }
      this.inv[k] = diagonal && !fixed[k] ? 1 / diagonal : 0;
    }
    for (let t = 0; t < slots.length; t++) if (slots[t]) p.potential[t] /= slots[t];
    for (let k = 1; k <= n; k++) p.rhs[tile[k]] -= this.r[k];
  }

  private apply(k: number, values: Float64Array) {
    const { edge, row } = this;
    const b = k * 4;
    const v = values[k];
    return edge[b] * (v - values[row[b]]) + edge[b + 1] * (v - values[row[b + 1]]) +
      edge[b + 2] * (v - values[row[b + 2]]) + edge[b + 3] * (v - values[row[b + 3]]);
  }

  /**
   * The 4×4 solution is an initial guess only, never a substitute for topology.
   * Refine the cut-cell residual on the exact face graph. This splits a tile even when
   * two live wires pass on opposite sides of a one-pixel insulator inside the tile.
   */
  solve(n: number, warm?: Float64Array) {
    const { coarse, r, dir, ad, inv, voltage: v, fixed, tile } = this;
    coarse.solve(32, 1.45);
    this.sweeps = coarse.sweeps;
    this.residual = 0;
    for (let k = 1; k <= n; k++) if (!fixed[k]) {
      const previous = warm?.[this.pixels[k]];
      v[k] = previous !== undefined && Number.isFinite(previous) ? previous : coarse.potential[tile[k]];
    }
    let norm = 0;
    for (let k = 1; k <= n; k++) {
      r[k] = fixed[k] ? 0 : r[k] - this.apply(k, v);
      dir[k] = r[k] * inv[k];
      norm += r[k] * dir[k];
      this.residual = Math.max(this.residual, Math.abs(r[k]));
    }
    for (let step = 0; this.residual > 1e-10 && step < Math.min(1024, n + 32); step++) {
      let denom = 0;
      for (let k = 1; k <= n; k++) {
        ad[k] = fixed[k] ? 0 : this.apply(k, dir);
        denom += dir[k] * ad[k];
      }
      if (!(denom > 0)) break;
      const alpha = norm / denom;
      let next = 0;
      this.residual = 0;
      this.sweeps++;
      for (let k = 1; k <= n; k++) {
        v[k] += alpha * dir[k];
        r[k] -= alpha * ad[k];
        this.residual = Math.max(this.residual, Math.abs(r[k]));
        next += r[k] * r[k] * inv[k];
      }
      const beta = next / norm;
      for (let k = 1; k <= n; k++) dir[k] = r[k] * inv[k] + beta * dir[k];
      norm = next;
    }
  }

  currents(n: number, jump: ReadonlyMap<number, number>) {
    const { voltage, sigma, row, edge, heat, pixels } = this;
    for (let k = 1; k <= n; k++) for (let axis = 0; axis < 2; axis++) {
      const j = k * 4 + 1 + axis * 2, a = row[j];
      const emf = jump.size ? jump.get(2 * pixels[k] + axis) ?? 0 : 0;
      const current = edge[j] * (voltage[k] - voltage[a] + emf);
      (axis ? this.iy : this.ix)[k] = Math.abs(current) < 1e-9 ? 0 : current;
      if (!a || Math.abs(current) < 1e-9) continue;
      // Each endpoint owns its half-face resistance. Sum = 0.05 * I² / g before the stability clamp.
      const dose = .025 * current * current;
      heat[k] += dose / sigma[k];
      heat[a] += dose / sigma[a];
    }
    for (let k = 1; k <= n; k++) heat[k] = Math.min(4, heat[k]);
  }
}
