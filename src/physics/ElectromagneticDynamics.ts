import type { FieldBounds } from './MagneticFieldEddy';
import { DETACHED } from '../core/Acid';
import { gasSpace } from '../core/DensityMotion';
import type { DirtyChunkManager } from '../core/DirtyChunkManager';
import type { GridWorld } from '../core/GridWorld';
import { density, LIQUID, MOVED, POWDER, SPARK, phase, properties } from '../core/materials';
import type { RigidBody2D } from './RigidBody2D';
import type { AirflowField } from './AirflowField';
import type { ParticlePool } from './ParticlePool';

export interface PlanarElectromagnetics {
  currentX(x: number, y: number): number;
  currentY(x: number, y: number): number;
  magneticZ(x: number, y: number): number;
  eddyX(x: number, y: number): number;
  eddyY(x: number, y: number): number;
  kelvinX(x: number, y: number): number;
  kelvinY(x: number, y: number): number;
}

const GAIN_LORENTZ = 0.05, GAIN_GRADIENT = 0.04;
const bounded = (v: number, cap: number) => Math.max(-cap, Math.min(cap, v));

/** J×B uses the screen's existing +x/right, +y/down basis; parameter Bz is normal to that basis. */
export function lorentzX(jy: number, bz: number) { return jy * bz; }
export function lorentzY(jx: number, bz: number) { return -jx * bz; }
function localX(f: PlanarElectromagnetics, x: number, y: number) {
  const jy = (f.currentY(x, y) + f.currentY(x, y - 1)) / 2 + f.eddyY(x, y);
  return GAIN_LORENTZ * lorentzX(jy, f.magneticZ(x, y));
}
function localY(f: PlanarElectromagnetics, x: number, y: number) {
  const jx = (f.currentX(x, y) + f.currentX(x - 1, y)) / 2 + f.eddyX(x, y);
  return GAIN_LORENTZ * lorentzY(jx, f.magneticZ(x, y));
}

export function applyRigidField(body: RigidBody2D, f: PlanarElectromagnetics) {
  let fx = 0, fy = 0, torque = 0;
  for (let i = 0; i < body.n; i++) {
    const mat = properties[body.mat[i]];
    if (mat.sigma === 0 && mat.chiM === 0) continue;
    const rx = body.cos * body.lx[i] - body.sin * body.ly[i];
    const ry = body.sin * body.lx[i] + body.cos * body.ly[i];
    const x = Math.floor(body.x + rx), y = Math.floor(body.y + ry);
    const ax = (mat.sigma > 0 ? localX(f, x, y) : 0) + GAIN_GRADIENT * mat.chiM * f.kelvinX(x, y);
    const ay = (mat.sigma > 0 ? localY(f, x, y) : 0) + GAIN_GRADIENT * mat.chiM * f.kelvinY(x, y);
    fx += ax;
    fy += ay;
    torque += rx * ay - ry * ax;
  }
  if (fx !== 0 || fy !== 0 || torque !== 0) {
    body.vx += bounded(fx / body.mass, 3);
    body.vy += bounded(fy / body.mass, 3);
    body.omega += bounded(torque / body.inertia, 0.45);
    body.rest = 0;
  }
}

/** A magnetic impulse turns an existing charged spark, never adding kinetic energy. */
export function deflectPlasma(particles: ParticlePool, field: PlanarElectromagnetics) {
  for (let k = 0; k < particles.count; k++) {
    const i = particles.active[k];
    if (particles.mat[i] !== SPARK) continue;
    const x = particles.x[i], y = particles.y[i];
    const turn = bounded(GAIN_LORENTZ * field.magneticZ(Math.floor(x), Math.floor(y)), .65);
    if (turn === 0) continue;
    const c = Math.cos(turn), s = Math.sin(turn), vx = particles.vx[i], vy = particles.vy[i];
    particles.vx[i] = c * vx + s * vy;
    particles.vy[i] = c * vy - s * vx;
  }
}

/** Continuous solver impulse becomes conservative fine-grid material exchanges.
 * Debt remainder is grid-local and can be snapshotted; the parcel swap keeps heat and composition. */
export class LiquidFieldImpulse {
  readonly debtX: Float32Array;
  readonly debtY: Float32Array;
  private readonly seen: Uint8Array;
  constructor(private readonly w: GridWorld) {
    this.debtX = new Float32Array(w.size);
    this.debtY = new Float32Array(w.size);
    this.seen = new Uint8Array(w.size);
  }

  step(f: PlanarElectromagnetics, dirty: DirtyChunkManager, tick: number, airflow?: AirflowField, box?: FieldBounds) {
    this.seen.fill(0);
    let moved = 0;
    const w = this.w;
    const left = box?.left ?? 0, right = box?.right ?? w.width;
    for (let y = box?.top ?? 0; y < (box?.bottom ?? w.height); y++) {
      const order = (y + tick) & 1 ? 1 : -1;
      for (let x = order > 0 ? left : right - 1; x >= left && x < right; x += order) {
        const i = y * w.width + x, mat = w.mat[i];
        if (this.seen[i]) continue;
        const p = properties[mat], liquid = phase[mat] === LIQUID;
        if ((!liquid && phase[mat] !== POWDER && !(w.flags[i] & DETACHED)) || p.sigma === 0 && p.chiM === 0) {
          this.debtX[i] = this.debtY[i] = 0;
          continue;
        }
        const gx = p.chiM > 0 ? f.kelvinX(x, y) * GAIN_GRADIENT * p.chiM : 0;
        const gy = p.chiM > 0 ? f.kelvinY(x, y) * GAIN_GRADIENT * p.chiM : 0;
        const fx = (gx + (p.sigma > 0 ? localX(f, x, y) : 0)) / density[mat];
        const fy = (gy + (p.sigma > 0 ? localY(f, x, y) : 0)) / density[mat];
        const ax = this.debtX[i] = bounded(this.debtX[i] * 0.9 + fx, 1.9);
        const ay = this.debtY[i] = bounded(this.debtY[i] * 0.9 + fy, 1.9);
        const axisX = Math.abs(ax) >= Math.abs(ay), dose = axisX ? ax : ay;
        if (Math.abs(dose) < 1) continue;
        const newX = x + (axisX ? Math.sign(dose) : 0), newY = y + (axisX ? 0 : Math.sign(dose));
        if (newX < 0 || newX >= w.width || newY < 0 || newY >= w.height || w.isBedrock(newX, newY)) continue;
        const j = newY * w.width + newX;
        if (!gasSpace[w.mat[j]] || this.seen[j]) continue;
        w.swap(i, j);
        this.seen[i] = this.seen[j] = 1;
        w.flags[j] |= MOVED;
        this.debtX[i] = this.debtY[i] = 0;
        this.debtX[j] = ax - (axisX ? Math.sign(dose) : 0);
        this.debtY[j] = ay - (axisX ? 0 : Math.sign(dose));
        dirty.touchMove(x, y, newX, newY);
        if (liquid) airflow?.wake(newX, newY, (newX - x) * .08, (newY - y) * .08);
        moved++;
      }
    }
    return moved;
  }
}
