import * as M from '../core/materials';
import { SimulationEngine } from '../core/SimulationEngine';
import { FaradaicChemistry } from '../physics/FaradaicChemistry';
import { ElectricField } from '../physics/ElectricField';
import { PhysicalVaultFields } from './PhysicalVaultFields';
import { hallBox, poolX, poolY } from './PhysicalBossHall';
import { fieldBytes } from './PhysicalBossNode';
import type { Player } from './Player';

export class PhysicalBossStorm {
  private readonly bath = new SimulationEngine(48, 48);
  private readonly chemistry = new FaradaicChemistry(this.bath.world);
  private readonly current = new ElectricField(this.bath.world);
  private readonly ring = new PhysicalVaultFields();
  private shardY = 0;
  private velocity = 0;
  private pulled = false;
  recovered = '';
  bz = 0;
  get bubbles() { return this.chemistry.hydrogenParcels; }
  get shard() { return this.shardY; }
  constructor(private readonly strikeDamage = 16) {
    this.current.setVoltage(14, 43, 32);
    this.ring.magnetic.coilAmplitude = .5;
  }
  activate(s: SimulationEngine) {
    hallBox(s, 790, 807, 1, 1, M.VOLTAGE_SRC);
    hallBox(s, 784, 642, 4, 4, M.AC_COIL);
    hallBox(s, 812, 642, 4, 4, M.AC_COIL);
  }
  counter(s: SimulationEngine) {
    if (s.world.mat[650 * s.world.width + 800] === M.MAGNET) return false;
    hallBox(s, 796, 648, 8, 6, M.MAGNET);
    return true;
  }

  // Coupled local electrolyte boundary. Only actual Faradaic changes cross back, never a cloned simulation tick.
  private split(s: SimulationEngine) {
    const w = s.world, local = this.bath.world, gas = s.atmosphere;
    for (let y = 0; y < 48; y++) for (let x = 0; x < 48; x++) {
      local.mat[y * 48 + x] = w.mat[(poolY + y) * w.width + poolX + x];
    }
    const start = (poolY >> 2) * gas.width + (poolX >> 2);
    for (let i = 0; i < 144; i++) {
      this.bath.atmosphere.oxygen[i] = gas.oxygen[start + Math.floor(i / 12) * gas.width + i % 12];
    }
    this.current.step();
    this.chemistry.step(this.bath, this.current);
    for (let i = 0; i < 144; i++) {
      gas.oxygen[start + Math.floor(i / 12) * gas.width + i % 12] = this.bath.atmosphere.oxygen[i];
    }
    for (let y = 0; y < 48; y++) for (let x = 0; x < 48; x++) {
      const i = (poolY + y) * w.width + poolX + x;
      const m = local.mat[y * 48 + x];
      if (m === M.HYDROGEN && M.properties[w.mat[i]].electrolyteClass !== 'NONE') {
        w.reactAt(poolX + x, poolY + y, m, true);
        s.dirty.touch(poolX + x, poolY + y);
        s.changed = true;
      }
      if (m === M.BRINE && this.current.hasCurrentAt(y * 48 + x)) {
        s.chemistry.energize(i, s.ticks);
      }
    }
  }
  private burning(s: SimulationEngine) {
    if (!this.bubbles) return false;
    const w = s.world;
    for (let y = 734; y < 808; y++) for (let x = 718; x < 882; x++) {
      const i = y * w.width + x;
      if (w.mat[i] === M.HYDROGEN && (w.flags[i] & M.BURNING)) return true;
    }
    return false;
  }

  /** Guided iron shaving. Outbound collision is never credited as a return strike. */
  private moveShard(s: SimulationEngine, p: Player) {
    const w = s.world, field = this.ring.magnetic;
    const ay = field.kelvinY(24, this.shardY - 632) * M.properties[M.IRON].chiM;
    this.velocity += Math.max(-.38, Math.min(.38, ay * .16)) + .015;
    if (this.velocity < 0) this.pulled = true;
    const n = Math.ceil(Math.abs(this.velocity));
    for (let i = 0; i < n; i++) {
      this.shardY += this.velocity / n;
      if (this.pulled && this.shardY <= 659) {
        this.recovered = '磁反制';
        this.shardY = 0;
        return;
      }
      const y = Math.floor(this.shardY), hit = 800 >= p.x && 800 < p.x + p.width && y >= p.y && y < p.y + p.height;
      if (hit || M.properties[w.mat[y * w.width + 800]].phase === 'SOLID' || y > 810) {
        if (hit) p.hurt(this.strikeDamage, '感应碎片');
        if (w.mat[(y - 1) * w.width + 800] === M.AIR) s.brush(800, y - 1, 0, M.IRON);
        this.shardY = 0;
        return;
      }
    }
  }
  step(s: SimulationEngine, p: Player, age: number) {
    if (this.burning(s)) {
      this.recovered = '气泡冲击';
      s.airflow.impulse(800, 778, 84, 9);
    }
    if (age % 3 === 0) this.split(s);
    this.ring.read(s.world, 776, 632);
    const mag = this.ring.magnetic;
    mag.step(s.ticks);
    this.bz = mag.magneticZ(10, 12);
    if (age % 90 === 45 && !this.shardY) {
      this.shardY = 660; this.velocity = 1.1; this.pulled = false;
    }
    if (this.shardY) this.moveShard(s, p);
  }
  save() {
    const c = this.chemistry;
    return { shardY: this.shardY, velocity: this.velocity, pulled: this.pulled, recovered: this.recovered, bz: this.bz,
      current: Array.from(this.current.snapshot()), magnet: Array.from(this.ring.magnetic.snapshot()),
      faces: Array.from(c.faces, ([k, q]) => ({ k, ...q })), base: Array.from(c.baseExcess),
      bubbles: c.hydrogenParcels, retained: c.oxygenRetained, spent: c.spentCharge };
  }
  restore(d: ReturnType<PhysicalBossStorm['save']>) {
    if (![d.shardY, d.velocity, d.bz].every(Number.isFinite) || d.shardY < 0 || d.shardY > 812 ||
      ![d.bubbles, d.retained, d.spent].every(n => Number.isSafeInteger(n) && n >= 0) ||
      !['', '磁反制', '气泡冲击'].includes(d.recovered) || typeof d.pulled !== 'boolean' ||
      d.base.length !== 144 || d.base.some(i => !Number.isInteger(i) || i < 0 || i > 65535) ||
      d.faces.length > 4608) throw RangeError('Invalid storm state');
    this.current.restore(fieldBytes(d.current));
    this.ring.magnetic.restore(fieldBytes(d.magnet));
    this.velocity = d.velocity; this.shardY = d.shardY; this.pulled = d.pulled;
    this.bz = d.bz; this.recovered = d.recovered;
    const c = this.chemistry;
    c.hydrogenParcels = c.waterParcels = d.bubbles;
    c.oxygenQuanta = d.bubbles * 16; c.oxygenRetained = d.retained; c.spentCharge = d.spent;
    c.baseExcess.set(d.base);
    c.faces.clear();
    for (const { k, ...q } of d.faces) {
      if (![k, q.electrode, q.parcel, q.kind, q.charge].every(Number.isSafeInteger) ||
        k < 0 || k >= 4608 || q.electrode < 0 || q.electrode >= 2304 || q.parcel < 0 ||
        q.parcel >= 2304 || c.faces.has(k)) throw RangeError('Invalid face');
      c.faces.set(k, q);
    }
  }
}
