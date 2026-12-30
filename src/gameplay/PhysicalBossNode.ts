import * as M from '../core/materials';
import type { SimulationEngine } from '../core/SimulationEngine';
import { hallBox, nodeFixture, nodeY } from './PhysicalBossHall';
import { PhysicalVaultFields } from './PhysicalVaultFields';

export function fieldBytes(data: number[]) {
  if (!Array.isArray(data) || data.length > 200000 ||
    data.some(i => !Number.isInteger(i) || i < 0 || i > 255)) throw RangeError('Invalid flux section');
  return Uint8Array.from(data);
}
type Release = '' | '涡流' | '焦耳' | '撞击';
export class PhysicalBossNode {
  readonly y = nodeY;
  readonly field = new PhysicalVaultFields();
  joule = 0;
  induction = 0;
  molten = false;
  release: Release = '';
  peakMomentum = 0;
  get broken() { return this.release !== ''; }
  constructor(readonly x: number) {}

  private damaged(s: SimulationEngine) {
    if (this.molten) return false;
    const w = s.world, row = (this.y + 7) * w.width + this.x;
    if (w.mat[row] !== M.SOLDER || w.mat[row - 5] !== M.GRAPHITE || w.mat[row + 4] !== M.GRAPHITE) {
      return true;
    }
    // The intact straight bridge is the common path. Only trace bypasses once it has a real gap.
    for (let dx = -4; dx < 4; dx++) {
      if (M.properties[w.mat[row + dx]].sigma <= 0) {
        return !this.field.connectedAt(w, this.x - 24, this.y - 26, 33 * 48 + 19, 33 * 48 + 28);
      }
    }
    return false;
  }
  supplyMode(s: SimulationEngine) {
    if (this.broken) return;
    const w = s.world, center = this.y * w.width + this.x;
    const powered = w.mat[center] === M.AC_COIL || w.mat[center - 12] === M.VOLTAGE_SRC;
    if (!powered) return 'coil';
    if (this.damaged(s)) return 'repair';
  }
  canSupply(s: SimulationEngine) { return !!this.supplyMode(s); }

  // An installed source is not a reason to abandon an otherwise repairable cold circuit.
  supply(s: SimulationEngine) {
    const mode = this.supplyMode(s);
    if (!mode) return false;
    if (mode === 'repair' || this.damaged(s)) {
      nodeFixture(s, this.x);
      this.induction = this.joule = 0;
    }
    if (mode === 'coil') hallBox(s, this.x - 2, this.y - 2, 4, 4, M.AC_COIL);
    return true;
  }

  private impact(s: SimulationEngine) {
    const bodies = s.explosions.rigid?.bodies;
    if (!bodies) return false;
    for (const b of bodies) {
      if (Math.abs(b.x - this.x) > 18 + b.radius || Math.abs(b.y - this.y - 10) > 10 + b.radius) continue;
      const dx = this.x - b.x, dy = this.y + 10 - b.y;
      const p = b.mass * (dx * b.vx + dy * b.vy) / Math.max(1, Math.hypot(dx, dy));
      if (p < 480) continue;
      for (let i = 0; i < b.n; i++) {
        if (M.properties[b.mat[i]].sigma <= 0) continue;
        const x = b.x + b.cos * b.lx[i] - b.sin * b.ly[i], y = b.y + b.sin * b.lx[i] + b.cos * b.ly[i];
        if (Math.abs(x - this.x) > 17 || Math.abs(y - this.y - 10) > 9) continue;
        this.peakMomentum = p;
        b.vx *= .24; b.vy *= .24;
        hallBox(s, this.x - 1, this.y + 6, 2, 4, M.AIR);
        return true;
      }
    }
    return false;
  }

  step(s: SimulationEngine) {
    if (this.broken) return false;
    if (this.impact(s)) { this.release = '撞击'; return true; }
    const f = this.field, x0 = this.x - 24, y0 = this.y - 26;
    const mat = f.read(s.world, x0, y0);
    if (!this.molten && !mat.includes(M.AC_COIL) && !mat.includes(M.VOLTAGE_SRC) &&
        !this.induction && !this.joule) return false;
    f.electric.step();
    f.magnetic.step(s.ticks, f.electric);
    for (let y = 32; y < 42; y++) for (let x = 18; x < 30; x++) {
      const m = mat[y * 48 + x];
      if (m === M.MOLTEN_SOLDER && this.induction + this.joule >= 426) this.molten = true;
      if (m !== M.SOLDER || x < 20 || x > 27 || y >= 36) continue;
      const j = f.electric.heatAt(x, y), h = f.magnetic.heatAt(x, y);
      if (j + h <= 0) continue;
      const q = s.thermal.depositEnergy(x0 + x, y0 + y, j + h);
      this.induction += q * h / (j + h);
      this.joule += q * j / (j + h);
    }
    const l = 33 * 48 + 19, r = l + 9;
    if (!this.molten || mat[l] !== M.GRAPHITE || mat[r] !== M.GRAPHITE || f.connected(l, r, true)) return false;
    this.release = this.joule > this.induction ? '焦耳' : '涡流';
    return true;
  }

  snapshot() {
    return { x: this.x, y: this.y, hp: Number(!this.broken), maxHp: 1, broken: this.broken,
      induction: this.induction, joule: this.joule, molten: this.molten, release: this.release,
      peakMomentum: this.peakMomentum };
  }
  save() {
    return { ...this.snapshot(), electric: Array.from(this.field.electric.snapshot()),
      magnetic: Array.from(this.field.magnetic.snapshot()) };
  }
  restore(v: ReturnType<PhysicalBossNode['save']>) {
    if (v.x !== this.x || v.y !== this.y || !['', '涡流', '焦耳', '撞击'].includes(v.release) ||
      typeof v.molten !== 'boolean' || ![v.joule, v.induction, v.peakMomentum].every(n => Number.isFinite(n) && n >= 0)
      || (v.release === '撞击' ? v.peakMomentum < 480 : v.release && (!v.molten || v.induction + v.joule < 426))) {
      throw RangeError('Invalid regulator');
    }
    this.field.electric.restore(fieldBytes(v.electric));
    this.field.magnetic.restore(fieldBytes(v.magnetic));
    this.joule = v.joule; this.induction = v.induction; this.peakMomentum = v.peakMomentum;
    this.molten = v.molten; this.release = v.release;
  }
}
