import type { CoarsePoisson } from './CoarsePoisson';

/** Static-boundary linear solve, reused only for byte-equivalent sources. Derived cache, not snapshot state. */
export class MagneticFieldMemo {
  private readonly rhs: Float64Array;
  private readonly solutions: Float64Array;
  private readonly signatures: Float64Array;
  private readonly capacity: number;
  private used = 0;
  private cursor = 0;

  constructor(private readonly n: number) {
    this.capacity = Math.max(1, Math.min(16, Math.floor((2 << 20) / (16 * n))));
    this.rhs = new Float64Array(n * this.capacity);
    this.solutions = new Float64Array(n * this.capacity);
    this.signatures = new Float64Array(this.capacity);
  }

  clear() { this.used = this.cursor = 0; }

  solve(grid: CoarsePoisson, sweeps: number, omega: number) {
    const { rhs, potential } = grid, n = this.n;
    let fingerprint = 0;
    for (let i = 0; i < n; i++) fingerprint += rhs[i] * (i + 1);
    for (let k = 0; k < this.used; k++) {
      if (this.signatures[k] !== fingerprint) continue;
      const at = k * n;
      let i = 0;
      for (; i < n; i++) if (!Object.is(rhs[i], this.rhs[at + i])) break;
      if (i !== n) continue;
      for (i = 0; i < n; i++) potential[i] = this.solutions[at + i];
      grid.sweeps = 0;
      return;
    }
    grid.solve(sweeps, omega);
    const k = this.cursor;
    this.cursor = (k + 1) % this.capacity;
    this.used = Math.min(this.capacity, this.used + 1);
    this.signatures[k] = fingerprint;
    this.rhs.set(rhs, k * n);
    this.solutions.set(potential, k * n);
  }
}
