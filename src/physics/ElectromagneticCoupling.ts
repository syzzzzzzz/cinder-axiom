import type { GridWorld } from '../core/GridWorld';
import { AIR, properties } from '../core/materials';
import type { SimulationEngine } from '../core/SimulationEngine';
import { setCoupledOperator, type CoupledOperator } from '../core/CoupledTick';
import { ElectromagneticSources } from './ElectromagneticSources';
import { ElectricField } from './ElectricField';
import { faradaicFor, setElectrochemistry } from './FaradaicChemistry';
import type { ConductorOverlay, FieldBounds } from './MagneticFieldEddy';
import { MagneticField, type FluxRect, type MagneticDipole } from './MagneticField';
import { applyRigidField, deflectPlasma, LiquidFieldImpulse,
  type PlanarElectromagnetics } from './ElectromagneticDynamics';
import type { RigidBody2D } from './RigidBody2D';

const active = new WeakMap<GridWorld, ElectromagneticCoupling>();
export const electromagneticFor = (w: GridWorld) => active.get(w);

export function setElectromagnetism(w: GridWorld, enabled: boolean, drivenOnly = false) {
  if (!enabled) {
    active.get(w)?.trackWorldSources(false);
    active.delete(w);
    setElectrochemistry(w, false);
    setCoupledOperator(w);
    return undefined;
  }
  const coupled = active.get(w) ?? new ElectromagneticCoupling(w);
  coupled.trackWorldSources(drivenOnly);
  active.set(w, coupled);
  setCoupledOperator(w, coupled);
  return coupled;
}

const NO_BODIES: readonly RigidBody2D[] = [];
const MAX_DOSE = 4;
const REMANENT = Uint8Array.from(properties, p => Number(p.remanence.some(Boolean)));
const CONDUCTS = Uint8Array.from(properties, p => Number(p.sigma > 0));
type AttachedDipole = MagneticDipole & { body: RigidBody2D };
interface Magnetization { mx: number; my: number; mz: number }

export class ElectromagneticCoupling implements CoupledOperator, PlanarElectromagnetics {
  drivenOnly = false;
  private index?: ElectromagneticSources;
  private readonly magneticBox: FieldBounds = {left:0, top:0, right:0, bottom:0};
  private _electric?: ElectricField;
  private _magnetic?: MagneticField;
  private _liquid?: LiquidFieldImpulse;
  private liveMagnetic = false;
  get sourceCount() { return this.index?.count ?? 0; }
  get allocated() { return !!(this._electric || this._magnetic || this._liquid); }
  get productionCache() {
    return Number(this._electric?.dirtyCircuit ?? true) |
      (Number(!!this._electric?.isPowered) << 1) | (Number(this.liveMagnetic) << 2);
  }
  restoreProductionCache(flags: number) {
    if (!this.index) throw new RangeError('PHS3: production cache requires a source index');
    this.electric.restoreIndexedCache(this.index.ports, Boolean(flags & 1), Boolean(flags & 2));
    this.liveMagnetic = Boolean(flags & 4);
    this.index.watchWires(this.canElectrify());
  }
  get electric() { return this._electric ??= new ElectricField(this.w); }
  get magnetic() { return this._magnetic ??= new MagneticField(this.w); }
  get liquid() { return this._liquid ??= new LiquidFieldImpulse(this.w); }

  trackWorldSources(drivenOnly: boolean) {
    this.drivenOnly = drivenOnly;
    if (drivenOnly) this.index ??= new ElectromagneticSources(this.w,
      (i, a, b) => this._electric?.terrainChanged(i, a, b));
    else {
      this.index?.dispose();
      this.index = undefined;
    }
  }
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
  constructor(private readonly w: GridWorld) {}
  currentX(x: number, y: number) { return this._electric?.currentX(x, y) ?? 0; }
  currentY(x: number, y: number) { return this._electric?.currentY(x, y) ?? 0; }
  magneticZ(x: number, y: number) { return this._magnetic?.magneticZ(x, y) ?? 0; }
  eddyX(x: number, y: number) { return this._magnetic?.eddyX(x, y) ?? 0; }
  eddyY(x: number, y: number) { return this._magnetic?.eddyY(x, y) ?? 0; }
  kelvinX(x: number, y: number) { return this._magnetic?.kelvinX(x, y) ?? 0; }
  kelvinY(x: number, y: number) { return this._magnetic?.kelvinY(x, y) ?? 0; }
  flux(rect: FluxRect) {
    return this._magnetic && (!this.drivenOnly || this.liveMagnetic)
      ? this._magnetic.flux(rect) : { flux: 0, rate: 0 };
  }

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
    this._electric?.clearConductors();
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
        this._electric?.setConductor(at, p.sigma);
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

  private canElectrify() {
    return !this.index || this.index.shouldElectrify(!!this._electric?.hasVoltageOverrides) ||
      !!this._electric?.hasDrive || !!faradaicFor(this.w);
  }

  /** A passive terminal, isolated unpowered circuit, or remote dormant coil must not alter field cadence. */
  shouldStep(s: SimulationEngine) {
    const index = this.index;
    if (!index) return true;
    const electric = this._electric, canDrive = this.canElectrify();
    index.watchWires(canDrive);
    if (electric?.isPowered || (canDrive && (!electric || electric.dirtyCircuit)) || faradaicFor(this.w)) return true;
    const b = index.magneticBounds;
    if (b && s.intersectsActiveWindow(b.left - 40, b.top - 40, b.right + 44, b.bottom + 44)) return true;
    const bodies = s.explosions.rigid?.bodies ?? NO_BODIES;
    for (const body of bodies) {
      const pad = body.radius + 40;
      if (!s.intersectsActiveWindow(body.x - pad, body.y - pad, body.x + pad, body.y + pad)) continue;
      for (let i = 0; i < body.n; i++) if (REMANENT[body.mat[i]]) return true;
    }
    // Process withdrawal/loss of the last local source once before returning to the ordinary path.
    if (!b && this.liveMagnetic && (!this.dipoles.length || !bodies.length)) return true;
    this.liveMagnetic = false;
    return false;
  }

  private localMagneticBounds() {
    if (!this.index || this._electric?.isPowered) return undefined;
    const { width, height } = this.w, fixed = this.index.magneticBounds;
    let l = fixed?.left ?? width, r = fixed?.right ?? -1;
    let t = fixed?.top ?? height, b = fixed?.bottom ?? -1;
    for (const m of this.dipoles) {
      const x = Math.floor(m.x), y = Math.floor(m.y), radius = Math.ceil(m.body.radius);
      l = Math.min(l, x - radius); r = Math.max(r, x + radius);
      t = Math.min(t, y - radius); b = Math.max(b, y + radius);
    }
    if (r < 0) return undefined;
    // The in-world source cluster gets a 40px grounded halo, including a moving magnet's body.
    // Explicit labs and connected electric conductors retain full-domain solves.
    const out = this.magneticBox;
    out.left = Math.max(0, l - 40) & ~3;
    out.top = Math.max(0, t - 40) & ~3;
    out.right = Math.min(width, (r + 44) & ~3);
    out.bottom = Math.min(height, (b + 44) & ~3);
    return out;
  }

  stepFields(s: SimulationEngine) {
    const bodies = s.explosions.rigid?.bodies ?? NO_BODIES;
    const canDrive = this.canElectrify(), chemistry = faradaicFor(this.w);
    // Ensure a live circuit sees the conductor raster before its first solve, never for a passive floor.
    const circuit = canDrive || this._electric?.isPowered ? this.electric : undefined;
    this.collectBodies(bodies);
    if (circuit) {
      chemistry?.prepare(circuit);
      circuit.step(this.index?.ports);
    }
    const bounds = this.localMagneticBounds();
    const history = this.index && this.liveMagnetic;
    const magnetic = !this.index || circuit?.isPowered || bounds || history ? this.magnetic : undefined;
    magnetic?.step(s.ticks, circuit?.isPowered ? circuit : undefined, this.dipoles,
      this.bodyRaster.size ? this.overlay : undefined, bounds);
    this.liveMagnetic = !!magnetic?.sources;
    if (!circuit?.isPowered && !magnetic?.sources && !magnetic?.totalHeat) {
      this._liquid?.debtX.fill(0);
      this._liquid?.debtY.fill(0);
      return;
    }
    const w = this.w;
    const left = bounds?.left ?? 0, right = bounds?.right ?? w.width;
    const top = bounds?.top ?? 0, bottom = bounds?.bottom ?? w.height;
    if (circuit?.isPowered || (magnetic?.totalHeat ?? 0) > 0) {
      for (let y = top; y < bottom; y++) for (let x = left, i = y * w.width + left; x < right; x++, i++) {
        if (!CONDUCTS[w.mat[i]]) continue;
        const dose = Math.min(MAX_DOSE, (magnetic?.heatAt(x, y) ?? 0) + (circuit?.heatAt(x, y) ?? 0));
        if (dose > 0) s.thermal.depositEnergy(x, y, dose);
      }
    }
    if (this.liquid.step(this, s.dirty, s.ticks, s.airflow, bounds)) s.changed = true;
    deflectPlasma(s.particles, this);
    for (const b of bodies) applyRigidField(b, this);
    for (let i = 0; i < this.dipoles.length; i++) {
      const b = this.dipoles[i].body;
      b.vx += (magnetic?.brakingX(i) ?? 0) / b.mass;
      b.vy += (magnetic?.brakingY(i) ?? 0) / b.mass;
    }
  }
  stepChemistry(s: SimulationEngine) {
    faradaicFor(this.w)?.step(s, this.electric);
  }
}
