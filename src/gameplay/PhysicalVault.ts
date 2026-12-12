import type { GridWorld } from '../core/GridWorld';
import * as M from '../core/materials';
import { observationCode } from '../core/PhysicalObservations';
import type { SimulationEngine } from '../core/SimulationEngine';
import { PhysicalVaultFields } from './PhysicalVaultFields';
import { layouts, stampVault, type VaultKind } from './PhysicalVaultFixtures';
export { VAULT_W, VAULT_H, VAULT_KINDS, type VaultKind } from './PhysicalVaultFixtures';

const at = (x: number, y: number) => y * 48 + x;
const samples = {
  THERMAL: [34, 33, 10, 3, M.WATER],
  MAGNETIC: [19, 34, 4, 4, M.MAGNET],
  FUSE: [22, 24, 4, 4, M.AC_COIL],
  GALVANIC: [16, 34, 15, 3, M.BRINE],
} as const;

export interface VaultState {
  version: number;
  x: number;
  y: number;
  kind: VaultKind;
  open: boolean;
  supplied: boolean;
  lastTick: number;
  travel: number;
  motion: number;
  velocity: number;
  current: number;
  charge: number;
  dose: number;
  molten: boolean;
  electric?: number[];
  magnetic?: number[];
}

function bytes(a: number[]) {
  if (!Array.isArray(a) || a.length > 200000 || a.some(v => !Number.isInteger(v) || v < 0 || v > 255)) {
    throw new RangeError('Invalid vault field section');
  }
  return Uint8Array.from(a);
}

/** One real side room. No damage counter or caller-controlled "open" command. */
export class PhysicalVault {
  readonly target: { x: number; y: number };
  readonly reward: { x: number; y: number };
  readonly hint: string;
  private fields?: PhysicalVaultFields;
  private data: VaultState;

  constructor(readonly x: number, readonly y: number, readonly kind: VaultKind) {
    const [tx, ty, hint] = layouts[kind];
    this.target = { x: x + tx, y: y + ty };
    this.reward = { x: x + 74, y: y + 36 };
    this.hint = hint;
    this.data = { version: 1, x, y, kind, open: false, supplied: false, lastTick: -1,
      travel: 0, velocity: 0, motion: 0, current: 0, charge: 0, dose: 0, molten: false };
  }

  get open() { return this.data.open; }
  get supplied() { return this.data.supplied; }
  get travel() { return this.data.travel; }
  get current() { return this.data.current; }
  get dose() { return this.data.dose; }
  get charge() { return this.data.charge; }
  get molten() { return this.data.molten; }
  private get window() { return this.fields ??= new PhysicalVaultFields(); }

  stamp(w: GridWorld) { stampVault(w, this.x, this.y, this.kind); }

  /** Lab control: DC is a real source with constant flux, not a bypass of the thermal detector. */
  setCoilPeriod(period: number) {
    if (!Number.isSafeInteger(period) || period < 0 || period === 1) throw new RangeError('Vault coil period');
    this.window.magnetic.coilPeriod = period;
  }

  /** Reject obstructed drops atomically. No pixel or supply is spent on a blocked site. */
  supply(sim: SimulationEngine) {
    if (this.open || this.supplied) return false;
    const [x, y, width, height, mat] = samples[this.kind], w = sim.world;
    for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
      if (w.mat[(this.y + y + j) * w.width + this.x + x + i] !== M.AIR) return false;
    }
    for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
      w.set(this.x + x + i, this.y + y + j, mat, true);
    }
    sim.dirty.curr.rect(this.x + x - 1, this.y + y - 1, this.x + x + width, this.y + y + height);
    this.data.supplied = sim.changed = true;
    return true;
  }

  /** Host calls once immediately after a solver tick. Repeated polls cannot advance the latch. */
  step(sim: SimulationEngine) {
    const d = this.data;
    if (d.open || d.lastTick === sim.ticks) return false;
    d.lastTick = sim.ticks;
    const mat = this.window.read(sim.world, this.x, this.y);
    const unlocked = this.kind === 'THERMAL' ? this.thermal(sim, mat)
      : this.kind === 'MAGNETIC' ? this.magnetic(sim, mat)
      : this.kind === 'FUSE' ? this.fuse(sim, mat) : this.galvanic(mat);
    if (!unlocked) return false;
    const w = sim.world;
    for (let y = this.y + 4; y < this.y + 44; y++) for (let x = this.x + 48; x < this.x + 54; x++) {
      const m = w.mat[y * w.width + x];
      if (m === M.OBSIDIAN || m === M.COPPER) w.set(x, y, M.AIR, true);
    }
    sim.dirty.curr.rect(this.x + 47, this.y + 3, this.x + 54, this.y + 44);
    d.open = sim.changed = true;
    return true;
  }

  private thermal(sim: SimulationEngine, mat: Uint8Array) {
    const f = this.window;
    if (mat[at(9, 30)] === M.OBSIDIAN && !f.connected(at(9, 30), at(9, 44), false)) return true;
    // Require an actual committed melt within the plug; shattering ice and painting water are distinct.
    const r = sim.world.observations;
    for (let i = 0; i < r.size; i++) {
      const k = (r.head + i) % r.capacity;
      if (r.kinds[k] !== observationCode.iceMelt) continue;
      const x = r.x[k] - this.x, y = r.y[k] - this.y;
      if (x >= 20 && x < 27 && y >= 31 && y < 36) return true;
    }
    if (mat[at(33, 42)] !== M.VOLTAGE_SRC || mat[at(44, 42)] !== M.GROUND) return false;
    if (M.phase[mat[at(34, 42)]] !== M.LIQUID || M.phase[mat[at(43, 42)]] !== M.LIQUID) return false;
    f.electric.step();
    this.data.current = f.electric.currentX(33, 42);
    return this.current > 1e-5;
  }

  private magnetic(sim: SimulationEngine, mat: Uint8Array) {
    const f = this.window, d = this.data, w = sim.world;
    for (let y = 28; y < 44; y++) for (let x = 24; x < 28; x++) {
      if (mat[at(x, y)] !== (x === 24 ? M.AEROGEL : M.OBSIDIAN)) return false;
    }
    if (!mat.includes(M.MAGNET)) { d.velocity = d.motion = 0; return false; }
    const x = 35 - d.travel;
    f.magnetic.step(sim.ticks);
    let ax = 0;
    for (let y = 36; y < 40; y++) for (let k = x; k < x + 4; k++) {
      if (mat[at(k, y)] !== M.IRON) return false;
      const p = M.properties[M.IRON];
      ax -= .04 * p.chiM * f.magnetic.kelvinX(k, y) / (16 * p.density);
    }
    // Guided 4×4 bolt: only the axial component does work, one fine cell of swept travel per tick.
    d.velocity = Math.max(0, Math.min(1, d.velocity + ax));
    d.motion += d.velocity;
    if (d.motion < 1) return false;
    for (let y = 36; y < 40; y++) if (mat[at(x - 1, y)] !== M.AIR) { d.velocity = d.motion = 0; return false; }
    for (let y = 36; y < 40; y++) for (let k = x; k < x + 4; k++) {
      const i = (this.y + y) * w.width + this.x + k;
      w.swap(i, i - 1);
    }
    sim.dirty.curr.rect(this.x + x - 1, this.y + 36, this.x + x + 3, this.y + 39);
    sim.changed = true;
    d.motion--;
    return ++d.travel === 7;
  }

  private fuse(sim: SimulationEngine, mat: Uint8Array) {
    const d = this.data, f = this.window;
    if (mat[at(12, 26)] !== M.VOLTAGE_SRC && !mat.includes(M.AC_COIL) && d.dose === 0) return false;
    f.electric.step();
    f.magnetic.step(sim.ticks, f.electric);
    d.current = f.electric.currentY(12, 27);
    for (let y = 32; y < 42; y++) for (let x = 18; x < 30; x++) {
      const m = mat[at(x, y)];
      if (m === M.MOLTEN_SOLDER && d.dose >= 426) d.molten = true;
      if (m !== M.SOLDER || y >= 36 || x < 20 || x > 27) continue;
      const q = f.electric.heatAt(x, y) + f.magnetic.heatAt(x, y);
      if (q > 0) d.dose += sim.thermal.depositEnergy(this.x + x, this.y + y, q);
    }
    const left = at(19, 33), right = at(28, 33);
    return d.molten && mat[left] === M.GRAPHITE && mat[right] === M.GRAPHITE && !f.connected(left, right, true);
  }

  private galvanic(mat: Uint8Array) {
    const f = this.window, d = this.data;
    d.current = 0;
    if (mat.includes(M.VOLTAGE_SRC) || mat.includes(M.GROUND) || mat.includes(M.AC_COIL)) return false;
    if (!f.passive.prepare(f.electric)) return false;
    f.electric.step();
    let wet = false;
    for (let y = 35; y < 43; y++) {
      if (f.passive.anodeAt(at(15, y), at(16, y)) &&
        M.properties[mat[at(30, y)]].electrolyteClass !== 'NONE' && mat[at(31, y)] === M.COPPER) wet = true;
    }
    if (!wet || mat[at(23, 43)] !== M.GRAPHITE) return false;
    d.current = f.electric.currentX(23, 43);
    if (d.current < -1e-5) d.charge -= d.current;
    return d.charge >= .1;
  }

  snapshot(): VaultState {
    const state = { ...this.data };
    if (this.fields) {
      state.electric = Array.from(this.fields.electric.snapshot());
      state.magnetic = Array.from(this.fields.magnetic.snapshot());
    }
    return state;
  }

  restore(state: VaultState) {
    const { electric, magnetic, ...d } = state;
    if (d.version !== 1 || d.x !== this.x || d.y !== this.y || d.kind !== this.kind ||
      typeof d.open !== 'boolean' || typeof d.molten !== 'boolean' || typeof d.supplied !== 'boolean' ||
      !Number.isSafeInteger(d.lastTick) || d.lastTick < -1 ||
      !Number.isInteger(d.travel) || d.travel < 0 || d.travel > (d.open ? 7 : 6) ||
      ![d.dose, d.motion, d.velocity, d.charge, d.current].every(Number.isFinite) ||
      d.motion < 0 || d.motion >= 1 || d.velocity < 0 || d.velocity > 1 ||
      d.dose < 0 || d.charge < 0 || !!electric !== !!magnetic) {
      throw new RangeError('Invalid vault state');
    }
    let fields: PhysicalVaultFields | undefined;
    if (electric && magnetic) {
      fields = new PhysicalVaultFields();
      fields.electric.restore(bytes(electric));
      fields.magnetic.restore(bytes(magnetic));
    }
    this.fields = fields;
    this.data = d;
  }
}
