import { solveBoundedMagnetic } from './BoundedMagneticSolve';
import type { GridWorld } from '../core/GridWorld';
import { properties } from '../core/materials';
import { CoarsePoisson } from './CoarsePoisson';

export type FieldBounds = { left: number; right: number; top: number; bottom: number };

export interface ConductorOverlay {
  /** Optional moving solid on a grid cell vacated by extraction. */
  sigmaAt(x: number, y: number): number;
  velocityX(x: number, y: number): number;
  velocityY(x: number, y: number): number;
}

const SIGMA = Float64Array.from(properties, p => p.sigma);
const ENERGY_GAIN = .05;
const MAX_DOSE = 4;

/**
 * Stream function at coarse cell centres, zero on excluded dual nodes.
 * Prolong to fine-grid corners before taking the circulation. A face therefore
 * has one signed flux, and the four incident face differences cancel exactly
 * (up to double rounding), even at an internal dielectric cut.
 */
export class MagneticFieldEddy {
  readonly stream: CoarsePoisson;
  readonly conductivity: Float64Array;
  readonly corner: Float64Array;
  readonly energy: Float64Array;
  readonly source: Float64Array;
  readonly motional: Float64Array;
  private readonly fineSigma: Float32Array;
  private readonly fineHeat: Float64Array;
  private readonly cornersWide: number;
  totalHeat = 0;

  constructor(private readonly w: GridWorld, width: number, height: number, module?: WebAssembly.Module | null) {
    this.stream = new CoarsePoisson(width, height, module);
    this.conductivity = new Float64Array(width * height);
    this.energy = new Float64Array(width * height);
    this.source = new Float64Array(width * height);
    this.motional = new Float64Array(width * height);
    this.fineSigma = new Float32Array(w.size);
    this.fineHeat = new Float64Array(w.size);
    this.cornersWide = w.width + 1;
    this.corner = new Float64Array(this.cornersWide * (w.height + 1));
  }

  /** A coarse stream-function node is never shared by disconnected sheets. */
  materials(overlay?: ConductorOverlay, box?: FieldBounds) {
    const w = this.w, nx = this.stream.nx;
    this.conductivity.fill(0);
    this.stream.status.fill(2);
    const left = box?.left ?? 0, top = box?.top ?? 0;
    const right = box?.right ?? w.width, bottom = box?.bottom ?? w.height;
    for (let y = top; y < bottom; y++) for (let x = left; x < right; x++) {
      const i = y * w.width + x;
      const s = SIGMA[w.mat[i]] || overlay?.sigmaAt(x, y) || 0;
      this.fineSigma[i] = s;
      if (!s) continue;
      const tile = ((y >> 2) + 2) * nx + (x >> 2) + 2;
      this.conductivity[tile] += s / 16;
    }
    for (let y = top; y + 3 < bottom; y += 4) for (let x = left; x + 3 < right; x += 4) {
      const tile = ((y >> 2) + 2) * nx + (x >> 2) + 2;
      if (!this.conductivity[tile]) continue;
      let full = true;
      for (let j = 0; j < 4 && full; j++) for (let k = 0; k < 4; k++) {
        if (!this.fineSigma[(y + j) * w.width + x + k]) { full = false; break; }
      }
      if (full) this.stream.status[tile] = 1;
    }
  }

  solve(bz: Float64Array, previous: Float64Array, overlay?: ConductorOverlay, box?: FieldBounds) {
    const p = this.stream, nx = p.nx, ny = p.ny;
    this.zero();
    this.materials(overlay, box);
    let changed = false;
    for (let y = 2; y < ny - 2; y++) for (let x = 2, i = 2 + y * nx; x < nx - 2; x++, i++) {
      if (p.status[i] !== 1) continue;
      // Material derivative along a moving conductor in an Eulerian magnetic field.
      const u = 4 * x - 6, v = 4 * y - 6;
      const advect = overlay ? ((bz[i + 1] - bz[i - 1]) * overlay.velocityX(u, v) +
        (bz[i + nx] - bz[i - nx]) * overlay.velocityY(u, v)) / 8 : 0;
      this.motional[i] = advect;
      const db = bz[i] - previous[i] + advect;
      this.source[i] = db;
      // Use x-right / y-down orientation: div[(1/sigma) grad(psi)] = -dBz/dt.
      p.rhs[i] = -db * 16;
      if (Math.abs(db) > 1e-12) changed = true;
      const s = this.conductivity[i];
      p.kx[i] = this.face(s, i + 1);
      p.ky[i] = this.face(s, i + nx);
      p.kx[i - 1] = this.face(s, i - 1);
      p.ky[i - nx] = this.face(s, i - nx);
    }
    if (!changed) return;
    if (box) solveBoundedMagnetic(p, box, 18, 1.35); else p.solve(18, 1.35);
    this.prolong(box);
    this.computeHeat(box);
  }

  private face(s: number, j: number) {
    return this.stream.status[j] === 1 ? 2 / (s + this.conductivity[j]) : 1 / s;
  }

  zero() {
    this.stream.reset();
    this.totalHeat = 0;
    this.energy.fill(0);
    this.fineHeat.fill(0);
    this.corner.fill(0);
    this.source.fill(0);
    this.motional.fill(0);
  }

  private prolong(box?: FieldBounds) {
    const { width, height } = this.w, sigma = this.fineSigma, p = this.stream, nx = p.nx, v = p.potential;
    const left = Math.max(1, (box?.left ?? 0) + 1), top = Math.max(1, (box?.top ?? 0) + 1);
    const right = box?.right ?? width, bottom = box?.bottom ?? height;
    for (let y = top; y < bottom; y++) for (let x = left, j = y * width + left; x < right; x++, j++) {
      if (!(sigma[j] && sigma[j - 1] && sigma[j - width] && sigma[j - width - 1])) continue;
      const ax = (x + 6) * .25, ay = (y + 6) * .25, xx = ax | 0, yy = ay | 0, i = yy * nx + xx;
      const dx = ax - xx, dy = ay - yy;
      // A tile with an insulating cut cannot share a stream node on its two sides.
      const tile = ((y >> 2) + 2) * nx + (x >> 2) + 2;
      if (p.status[tile] !== 1 && (x & 3) && (y & 3)) continue;
      this.corner[y * this.cornersWide + x] = (v[i] * (1 - dx) + v[i + 1] * dx) * (1 - dy)
        + (v[i + nx] * (1 - dx) + v[i + nx + 1] * dx) * dy;
    }
  }

  /** Signed current on the right/bottom face of a fine pixel. */
  currentX(x: number, y: number) {
    const i = y * this.cornersWide + x + 1;
    return this.corner[i + this.cornersWide] - this.corner[i];
  }

  currentY(x: number, y: number) {
    const i = (y + 1) * this.cornersWide + x;
    return this.corner[i] - this.corner[i + 1];
  }

  heat(x: number, y: number) { return this.fineHeat[y * this.w.width + x]; }

  private dose(x: number, y: number) {
    const s = this.fineSigma[y * this.w.width + x];
    if (!s) return 0;
    const r = this.currentX(x, y), l = this.currentX(x - 1, y);
    const b = this.currentY(x, y), t = this.currentY(x, y - 1);
    return Math.min(MAX_DOSE, ENERGY_GAIN * .5 * (r * r + l * l + b * b + t * t) / s);
  }

  private computeHeat(box?: FieldBounds) {
    const nx = this.stream.nx;
    const left = box?.left ?? 0, right = box?.right ?? this.w.width;
    const top = box?.top ?? 0, bottom = box?.bottom ?? this.w.height;
    for (let y = top; y < bottom; y++) for (let x = left; x < right; x++) {
      if (!this.fineSigma[y * this.w.width + x]) continue;
      const heat = this.fineHeat[y * this.w.width + x] = this.dose(x, y);
      this.energy[((y >> 2) + 2) * nx + (x >> 2) + 2] += heat;
      this.totalHeat += heat;
    }
  }

  /** Only recomputed workspace is omitted. Source, current, and charge histories are not reset. */
  recover(overlay?: ConductorOverlay) {
    this.materials(overlay);
    this.corner.fill(0);
    this.prolong();
    this.energy.fill(0);
    this.fineHeat.fill(0);
    this.totalHeat = 0;
    this.computeHeat();
  }
}
