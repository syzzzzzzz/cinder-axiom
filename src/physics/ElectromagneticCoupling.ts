import type { GridWorld } from '../core/GridWorld';
import { AIR, properties } from '../core/materials';
import type { SimulationEngine } from '../core/SimulationEngine';
import { setCoupledOperator, type CoupledOperator } from '../core/CoupledTick';
import { ElectricField } from './ElectricField';
import { faradaicFor, setElectrochemistry } from './FaradaicChemistry';
import type { ConductorOverlay } from './MagneticFieldEddy';
import { MagneticField, type MagneticDipole } from './MagneticField';
import { applyRigidField, deflectPlasma, LiquidFieldImpulse,
  type PlanarElectromagnetics } from './ElectromagneticDynamics';
import type { RigidBody2D } from './RigidBody2D';

const active = new WeakMap<GridWorld, ElectromagneticCoupling>();
export const electromagneticFor = (w: GridWorld) => active.get(w);

export function setElectromagnetism(w: GridWorld, enabled: boolean) {
  if (!enabled) {
    active.delete(w);
    setElectrochemistry(w, false);
    setCoupledOperator(w);
    return undefined;
  }
  const coupled = active.get(w) ?? new ElectromagneticCoupling(w);
  active.set(w, coupled);
  setCoupledOperator(w, coupled);
  return coupled;
}

const NO_BODIES: readonly RigidBody2D[] = [];
const MAX_DOSE = 4;
const CONDUCTS = Uint8Array.from(properties, p => Number(p.sigma > 0));
type AttachedDipole = MagneticDipole & { body: RigidBody2D };
interface Magnetization { mx: number; my: number; mz: number }

export class ElectromagneticCoupling implements CoupledOperator, PlanarElectromagnetics {
  readonly electric: ElectricField;
  readonly magnetic: MagneticField;
  readonly liquid: LiquidFieldImpulse;
  private readonly dipoles: AttachedDipole[] = [];
  private readonly dipolePool: AttachedDipole[] = [];
  readonly bodyPoles = new Map<number, Magnetization>();
  private readonly bodyRaster = new Map<number, { sigma: number; body: RigidBody2D }>();
  private readonly rasterPool: { sigma: number; body: RigidBody2D }[] = [];
  private readonly overlay: ConductorOverlay = {
    sigmaAt: (x, y) => this.bodyRaster.get(y * this.w.width + x)?.sigma ?? 0,
    velocityX: (x, y) => this.bodyRaster.get(y * this.w.width + x)?.body.vx ?? 0,
    velocityY: (x, y) => this.bodyRaster.get(y * this.w.width + x)?.body.vy ?? 0,
  };
  constructor(private readonly w: GridWorld) {
    this.electric = new ElectricField(w);
    this.magnetic = new MagneticField(w);
    this.liquid = new LiquidFieldImpulse(w);
  }
  currentX(x: number, y: number) { return this.electric.currentX(x, y); }
  currentY(x: number, y: number) { return this.electric.currentY(x, y); }
  magneticZ(x: number, y: number) { return this.magnetic.magneticZ(x, y); }
  eddyX(x: number, y: number) { return this.magnetic.eddyX(x, y); }
  eddyY(x: number, y: number) { return this.magnetic.eddyY(x, y); }
  kelvinX(x: number, y: number) { return this.magnetic.kelvinX(x, y); }
  kelvinY(x: number, y: number) { return this.magnetic.kelvinY(x, y); }

  setBodyPolarization(bodyId: number, mx: number, my: number, mz: number) {
    if (!Number.isSafeInteger(bodyId) || bodyId < 1 || ![mx, my, mz].every(v => Number.isFinite(v) &&
      Math.abs(v) <= 10)) throw new RangeError('Invalid game dipole');
    this.bodyPoles.set(bodyId, { mx, my, mz });
  }

  restoreFields(electric: Uint8Array, magnetic: Uint8Array, bodies: readonly RigidBody2D[] = NO_BODIES) {
    this.electric.restore(electric);
    this.collectBodies(bodies);
    this.magnetic.restore(magnetic, this.overlay);
  }

  private collectBodies(bodies: readonly RigidBody2D[]) {
    this.electric.clearConductors();
    this.dipoles.length = 0;
    this.bodyRaster.clear();
    let rasterCount = 0;
    const w = this.w;
    for (const b of bodies) {
      let mx = 0, my = 0, mz = 0;
      for (let i = 0; i < b.n; i++) {
        const p = properties[b.mat[i]], mag = p.remanence;
        mx += mag[0];
        my += mag[1];
        mz += mag[2];
        if (p.sigma === 0) continue;
        const x = Math.floor(b.x + b.cos * b.lx[i] - b.sin * b.ly[i]);
        const y = Math.floor(b.y + b.sin * b.lx[i] + b.cos * b.ly[i]);
        if (x < 0 || y < 0 || x >= w.width || y >= w.height || w.mat[y * w.width + x] !== AIR) continue;
        const at = y * w.width + x, k = rasterCount++;
        this.electric.setConductor(at, p.sigma);
        const cell = this.rasterPool[k] ?? (this.rasterPool[k] = { sigma: 0, body: b });
        cell.sigma = p.sigma;
        cell.body = b;
        this.bodyRaster.set(at, cell);
      }
      if (mx === 0 && my === 0 && mz === 0) continue;
      const pole = this.bodyPoles.get(b.id);
      if (pole) { mx = pole.mx * b.n; my = pole.my * b.n; mz = pole.mz * b.n; }
      const j = this.dipoles.length;
      const d = this.dipolePool[j] ??
        (this.dipolePool[j] = { body: b, x: 0, y: 0, mx: 0, my: 0, mz: 0, vx: 0, vy: 0 });
      d.x = b.x; d.y = b.y; d.vx = b.vx; d.vy = b.vy; d.body = b;
      d.mx = (b.cos * mx - b.sin * my) / b.n;
      d.my = (b.sin * mx + b.cos * my) / b.n;
      d.mz = mz / b.n;
      this.dipoles.push(d);
    }
  }

  stepFields(s: SimulationEngine) {
    const bodies = s.explosions.rigid?.bodies ?? NO_BODIES;
    this.collectBodies(bodies);
    faradaicFor(this.w)?.prepare(this.electric);
    this.electric.step();
    this.magnetic.step(s.ticks, this.electric, this.dipoles, this.bodyRaster.size ? this.overlay : undefined);
    if (!this.electric.isPowered && !this.magnetic.sources && !this.magnetic.totalHeat) {
      this.liquid.debtX.fill(0);
      this.liquid.debtY.fill(0);
      return;
    }
    const w = this.w;
    for (let i = 0; i < w.size; i++) {
      if (!CONDUCTS[w.mat[i]]) continue;
      const x = i % w.width, y = Math.floor(i / w.width);
      const dose = Math.min(MAX_DOSE, this.magnetic.heatAt(x, y) + this.electric.heatAt(x, y));
      if (dose > 0) s.thermal.depositEnergy(x, y, dose);
    }
    if (this.liquid.step(this, s.dirty, s.ticks, s.airflow)) s.changed = true;
    deflectPlasma(s.particles, this);
    for (const b of bodies) applyRigidField(b, this);
    for (let i = 0; i < this.dipoles.length; i++) {
      const b = this.dipoles[i].body;
      b.vx += this.magnetic.brakingX(i) / b.mass;
      b.vy += this.magnetic.brakingY(i) / b.mass;
    }
  }
  stepChemistry(s: SimulationEngine) {
    faradaicFor(this.w)?.step(s, this.electric);
  }
}
