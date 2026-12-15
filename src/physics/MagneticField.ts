import { solveBoundedMagnetic } from './BoundedMagneticSolve';
import type { GridWorld } from '../core/GridWorld';
import { properties } from '../core/materials';
import { MagneticFieldMemo } from './MagneticFieldMemo';
import { CoarsePoisson } from './CoarsePoisson';
import { MagneticFieldEddy, type ConductorOverlay, type FieldBounds } from './MagneticFieldEddy';
import { restoreMagnetic, snapshotMagnetic } from './MagneticFieldState';

export interface MagneticDipole {
  x: number;
  y: number;
  mx: number;
  my: number;
  mz: number;
  vx: number;
  vy: number;
}

export interface CurrentSampler {
  currentX(x: number, y: number): number;
  currentY(x: number, y: number): number;
}

type Polarization = readonly [number, number, number];
export type FluxRect = { x0: number; y0: number; x1: number; y1: number };
const EMPTY: readonly MagneticDipole[] = Object.freeze([]);
const STEP = 4, HALF_GRAD = .5 / STEP;
const MAGNET_GAIN = 160, POLE_GAIN = 14, SWEEPS = 28;
const lanes = Uint8Array.from(properties, p => Number(p.remanence.some(Boolean)) |
  (p.fieldSource === 'AC_COIL' ? 2 : 0) | (p.sigma > 0 ? 4 : 0));
const valid = (n: number) => Number.isFinite(n) && Math.abs(n) <= 1000;

/** Relative, quasi-static 2.5D field in solver ticks. No thermal writes or host callbacks. */
export class MagneticField {
  readonly az: CoarsePoisson;
  readonly z: CoarsePoisson;
  readonly induced: MagneticFieldEddy;
  readonly previous: Float64Array;
  readonly mounts = new Map<number, Polarization>();
  private readonly planarMemo: MagneticFieldMemo;
  private readonly axialMemo: MagneticFieldMemo;
  private readonly mx: Float64Array;
  private readonly my: Float64Array;
  private readonly jx: Float64Array;
  private readonly jy: Float64Array;
  private readonly bx: Float64Array;
  private readonly by: Float64Array;
  private readonly squared: Float64Array;
  private readonly forceX = new Float64Array(128);
  private readonly forceY = new Float64Array(128);
  private readonly dissipation = new Float64Array(128);
  private readonly shares = new Float64Array(128);
  initialized = false;
  coilAmplitude = 1;
  coilPeriod = 12;
  sources = 0;
  sweeps = 0;
  eddyWork = 0;

  constructor(readonly world: GridWorld, module?: WebAssembly.Module | null) {
    const width = Math.ceil(world.width / STEP) + 4, height = Math.ceil(world.height / STEP) + 4;
    this.az = new CoarsePoisson(width, height, module);
    this.z = new CoarsePoisson(width, height, module);
    this.induced = new MagneticFieldEddy(world, width, height, module);
    const n = width * height;
    this.planarMemo = new MagneticFieldMemo(n);
    this.axialMemo = new MagneticFieldMemo(n);
    this.previous = new Float64Array(n);
    this.mx = new Float64Array(n);
    this.my = new Float64Array(n);
    this.jx = new Float64Array(n);
    this.jy = new Float64Array(n);
    this.bx = new Float64Array(n);
    this.by = new Float64Array(n);
    this.squared = new Float64Array(n);
    this.boundary(this.az);
    this.boundary(this.z);
  }

  get backend() { return this.az.backend; }
  get totalHeat() { return this.induced.totalHeat; }

  private boundary(p: CoarsePoisson) {
    p.kx.fill(1);
    p.ky.fill(1);
    p.status.fill(2);
    for (let y = 1; y < p.ny - 1; y++) p.status.fill(1, y * p.nx + 1, (y + 1) * p.nx - 1);
  }

  private inside(x: number, y: number) {
    return x >= 0 && y >= 0 && x < this.world.width && y < this.world.height;
  }

  setPolarization(x: number, y: number, mx: number, my: number, mz: number) {
    if (!this.inside(x, y) || !Number.isInteger(x) || !Number.isInteger(y) ||
      !valid(mx) || !valid(my) || !valid(mz)) throw new RangeError('Magnet polarization');
    this.mounts.set(y * this.world.width + x, [mx, my, mz]);
  }

  private slot(x: number, y: number) {
    return ((y >> 2) + 2) * this.az.nx + (x >> 2) + 2;
  }

  private put(i: number, mx: number, my: number, mz: number, fraction: number) {
    this.mx[i] += fraction * mx * MAGNET_GAIN;
    this.my[i] += fraction * my * MAGNET_GAIN;
    this.z.rhs[i] -= fraction * mz * POLE_GAIN;
  }

  private dipole(m: MagneticDipole) {
    if (!this.inside(m.x, m.y)) return;
    const u = m.x / STEP + 1.5, v = m.y / STEP + 1.5;
    const x = Math.floor(u), y = Math.floor(v), fx = u - x, fy = v - y;
    const i = y * this.az.nx + x;
    this.put(i, m.mx, m.my, m.mz, (1 - fx) * (1 - fy));
    this.put(i + 1, m.mx, m.my, m.mz, fx * (1 - fy));
    this.put(i + this.az.nx, m.mx, m.my, m.mz, (1 - fx) * fy);
    this.put(i + this.az.nx + 1, m.mx, m.my, m.mz, fx * fy);
  }

  private collect(tick: number, currents?: CurrentSampler, box?: FieldBounds) {
    const { width, height, mat } = this.world;
    const period = this.coilPeriod;
    if (!valid(this.coilAmplitude) || !Number.isSafeInteger(period) || period < 0 || period === 1) {
      throw new RangeError('Invalid coil drive');
    }
    const coil = this.coilAmplitude * (period ? Math.cos((tick % period) * 2 * Math.PI / period) : 1);
    this.mx.fill(0);
    this.my.fill(0);
    this.jx.fill(0);
    this.jy.fill(0);
    this.z.rhs.fill(0);
    this.sources = 0;
    const left = box?.left ?? 0, right = box?.right ?? width;
    const top = box?.top ?? 0, bottom = box?.bottom ?? height;
    for (let y = top; y < bottom; y++) for (let x = left, i = y * width + left; x < right; x++, i++) {
      const mask = lanes[mat[i]];
      if (!mask) continue;
      const k = this.slot(x, y);
      if (mask & 1) {
        const m = properties[mat[i]].remanence;
        const a = this.mounts.get(i) ?? m;
        this.put(k, a[0], a[1], a[2], 1 / 16);
        this.sources++;
      }
      if (mask & 2) {
        this.put(k, 0, 0, coil, 1 / 16);
        this.sources++;
      }
      if (!currents || !(mask & 4)) continue;
      const u = currents.currentX(x, y), v = currents.currentY(x, y);
      if (u || v) {
        this.jx[k] += u / 16;
        this.jy[k] += v / 16;
        this.sources++;
      }
    }
  }

  private solvePotentials(box?: FieldBounds) {
    const a = this.az, z = this.z, w = a.nx;
    a.potential.fill(0);
    z.potential.fill(0);
    a.rhs.fill(0);
    let inPlane = false, vertical = false;
    for (let y = 1; y < a.ny - 1; y++) for (let x = 1, i = y * w + 1; x < w - 1; x++, i++) {
      a.rhs[i] = -2 * (this.my[i + 1] - this.my[i - 1] - this.mx[i + w] + this.mx[i - w]);
      z.rhs[i] -= 2 * (this.jy[i + 1] - this.jy[i - 1] - this.jx[i + w] + this.jx[i - w]);
      if (a.rhs[i]) inPlane = true;
      if (z.rhs[i]) vertical = true;
    }
    // A common zero start is deliberate: static sources never warm-start into spurious dB/dt.
    if (inPlane) {
      if (box) solveBoundedMagnetic(a, box, SWEEPS, 1.6); else this.planarMemo.solve(a, SWEEPS, 1.6);
      this.sweeps += a.sweeps;
    }
    if (vertical) {
      if (box) solveBoundedMagnetic(z, box, SWEEPS, 1.6); else this.axialMemo.solve(z, SWEEPS, 1.6);
      this.sweeps += z.sweeps;
    }
    this.recoverGradients();
  }

  recoverGradients() {
    const w = this.az.nx, a = this.az.potential, z = this.z.potential;
    for (let y = 1; y < this.az.ny - 1; y++) for (let i = y * w + 1; i < (y + 1) * w - 1; i++) {
      const x = (a[i + w] - a[i - w]) * HALF_GRAD;
      const v = (a[i - 1] - a[i + 1]) * HALF_GRAD;
      this.bx[i] = x;
      this.by[i] = v;
      this.squared[i] = x * x + v * v + z[i] * z[i];
    }
  }

  private boundaryKey = '';
  private boundSolve(box?: FieldBounds) {
    const key = box ? box.left + ':' + box.top + ':' + box.right + ':' + box.bottom : '';
    if (key === this.boundaryKey) return;
    this.boundaryKey = key;
    this.planarMemo.clear(); this.axialMemo.clear();
    for (const f of [this.az, this.z]) {
      if (!box) { this.boundary(f); continue; }
      f.status.fill(2);
      const left = (box.left >> 2) + 2, right = (box.right >> 2) + 2;
      for (let y = (box.top >> 2) + 2; y < (box.bottom >> 2) + 2; y++)
        f.status.fill(1, y * f.nx + left, y * f.nx + right);
    }
  }

  step(tick: number, currents?: CurrentSampler, moving = EMPTY, overlay?: ConductorOverlay, box?: FieldBounds) {
    if (!Number.isSafeInteger(tick) || tick < 0 || moving.length > this.forceX.length) {
      throw new RangeError('Magnetic field tick or source count');
    }
    this.sweeps = this.eddyWork = 0;
    this.forceX.fill(0);
    this.forceY.fill(0);
    this.boundSolve(box);
    this.collect(tick, currents, box);
    for (let j = 0; j < moving.length; j++) {
      const m = moving[j];
      if (!(valid(m.mx) && valid(m.my) && valid(m.mz) && valid(m.vx) && valid(m.vy))) {
        throw new RangeError('Invalid magnetic dipole');
      }
      this.dipole(m);
      this.sources++;
    }
    this.previous.set(this.z.potential);
    if (!this.sources && !this.previous.some(Boolean) && !this.az.potential.some(Boolean)) {
      if (this.induced.totalHeat) this.induced.zero();
      this.initialized = true;
      return;
    }
    this.solvePotentials(box);
    if (!this.initialized) this.previous.set(this.z.potential);
    this.initialized = true;
    this.induced.solve(this.z.potential, this.previous, overlay, box);
    this.sweeps += this.induced.stream.sweeps;
    if (moving.length && this.totalHeat > 0) this.brake(moving);
  }

  /**
   * Energy projection of the back-reaction onto the dipoles' actual velocities.
   * A stationary source or an insulating tube gives no braking. Approximate
   * source allocation by the local convective part of dB/dt, never by tube ID.
   */
  private brake(moving: readonly MagneticDipole[]) {
    const w = this.az.nx, b = this.z.potential, energy = this.induced.energy;
    this.dissipation.fill(0);
    for (let i = 0; i < energy.length; i++) {
      if (!energy[i]) continue;
      const x = ((i % w) - 1.5) * STEP, y = (Math.floor(i / w) - 1.5) * STEP;
      const gx = (b[i + 1] - b[i - 1]) * HALF_GRAD, gy = (b[i + w] - b[i - w]) * HALF_GRAD;
      let sum = 0;
      for (let j = 0; j < moving.length; j++) {
        const m = moving[j], dx = x - m.x, dy = y - m.y;
        const share = Math.abs(m.mz * (gx * m.vx + gy * m.vy)) / (1 + (dx * dx + dy * dy) / 256);
        this.shares[j] = share;
        sum += share;
      }
      if (sum <= 1e-10) continue;
      const external = Math.abs(this.induced.motional[i]);
      const gain = Math.min(1, sum / (Math.abs(this.induced.source[i]) + external + 1e-12));
      // Integrate J × B on the same fine faces used for Joule accounting.
      let fx = 0, fy = 0;
      for (let v = y - 2; v < y + 2; v++) for (let u = x - 2; u < x + 2; u++) {
        fx += (this.eddyY(u, v) + this.eddyY(u, v - 1)) * .025 * b[i];
        fy -= (this.eddyX(u, v) + this.eddyX(u - 1, v)) * .025 * b[i];
      }
      for (let j = 0; j < moving.length; j++) {
        const fraction = this.shares[j] / sum;
        this.forceX[j] += fraction * fx;
        this.forceY[j] += fraction * fy;
        this.dissipation[j] += gain * energy[i] * fraction;
      }
    }
    for (let j = 0; j < moving.length; j++) {
      const m = moving[j], speed2 = m.vx * m.vx + m.vy * m.vy;
      const loss = Math.max(0, -this.forceX[j] * m.vx - this.forceY[j] * m.vy);
      const work = speed2 > 1e-12 ? Math.min(loss, this.dissipation[j]) : 0;
      const drag = work ? work / speed2 : 0;
      this.forceX[j] = -drag * m.vx;
      this.forceY[j] = -drag * m.vy;
      this.eddyWork += work;
    }
  }

  brakingX(index: number) { return this.forceX[index] ?? 0; }
  brakingY(index: number) { return this.forceY[index] ?? 0; }
  magneticX(x: number, y: number) { return this.inside(x, y) ? this.bx[this.slot(x, y)] : 0; }
  magneticY(x: number, y: number) { return this.inside(x, y) ? this.by[this.slot(x, y)] : 0; }
  magneticZ(x: number, y: number) { return this.inside(x, y) ? this.z.potential[this.slot(x, y)] : 0; }
  eddyX(x: number, y: number) { return this.inside(x, y) ? this.induced.currentX(x | 0, y | 0) : 0; }
  eddyY(x: number, y: number) { return this.inside(x, y) ? this.induced.currentY(x | 0, y | 0) : 0; }
  heatAt(x: number, y: number) { return this.inside(x, y) ? this.induced.heat(x | 0, y | 0) : 0; }

  private gradient(x: number, y: number, stride: number) {
    if (!this.inside(x, y)) return 0;
    const i = this.slot(x, y);
    return (this.squared[i + stride] - this.squared[i - stride]) * HALF_GRAD;
  }
  kelvinX(x: number, y: number) { return this.gradient(x, y, 1); }
  kelvinY(x: number, y: number) { return this.gradient(x, y, this.az.nx); }

  flux(rect: FluxRect) {
    const x0 = Math.max(0, Math.ceil(rect.x0)), x1 = Math.min(this.world.width - 1, Math.floor(rect.x1));
    const y0 = Math.max(0, Math.ceil(rect.y0)), y1 = Math.min(this.world.height - 1, Math.floor(rect.y1));
    let flux = 0, rate = 0;
    const b = this.z.potential;
    for (let y = y0; y <= y1; y = (y | 3) + 1) for (let x = x0; x <= x1; x = (x | 3) + 1) {
      const area = (Math.min(x | 3, x1) - x + 1) * (Math.min(y | 3, y1) - y + 1);
      const i = this.slot(x, y);
      flux += b[i] * area;
      rate += (b[i] - this.previous[i]) * area;
    }
    return { flux, rate };
  }

  snapshot() { return snapshotMagnetic(this); }
  restore(bytes: Uint8Array, overlay?: ConductorOverlay) { restoreMagnetic(this, bytes, overlay); }
}
