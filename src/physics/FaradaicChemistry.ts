import type { GridWorld } from '../core/GridWorld';
import type { SimulationEngine } from '../core/SimulationEngine';
import { ACID, BRINE, FIRE, HYDROGEN, SPARK, properties } from '../core/materials';
import type { ElectricField } from './ElectricField';
import { GalvanicInterfaces } from './GalvanicInterfaces';

const SCALE = 1_000_000;
const SPLIT = 5 * SCALE, OXIDIZE = .24 * SCALE;
interface InterfaceCharge { electrode: number; parcel: number; kind: number; charge: number }
const isElectrolyte = (m: number) => properties[m].electrolyteClass !== 'NONE';
const isElectrode = (m: number) => properties[m].phase === 'SOLID' && properties[m].sigma > 0;

export class FaradaicChemistry {
  readonly faces = new Map<number, InterfaceCharge>();
  readonly galvanic: GalvanicInterfaces;
  readonly region: Int32Array;
  readonly queue: Int32Array;
  readonly baseExcess: Uint16Array;
  private readonly baseWidth: number;
  private readonly electrodeSpan: Float64Array;
  private readonly anodes: InterfaceCharge[] = [];
  private readonly cathodes: InterfaceCharge[] = [];
  waterParcels = 0;
  hydrogenParcels = 0;
  oxygenQuanta = 0;
  oxygenRetained = 0;
  dissolvedParcels = 0;
  spentCharge = 0;

  constructor(readonly world: GridWorld) {
    this.galvanic = new GalvanicInterfaces(world);
    this.region = new Int32Array(world.size);
    this.queue = new Int32Array(world.size);
    this.electrodeSpan = new Float64Array(world.size + 1);
    this.baseWidth = Math.ceil(world.width / 4);
    this.baseExcess = new Uint16Array(this.baseWidth * Math.ceil(world.height / 4));
  }

  prepare(electric: ElectricField) { this.galvanic.prepare(electric); }

  alkalinityAt(x: number, y: number) {
    if (x < 0 || y < 0 || x >= this.world.width || y >= this.world.height) return 0;
    return this.baseExcess[(x >> 2) + (y >> 2) * this.baseWidth];
  }

  private releaseBase(s: SimulationEngine, x: number, y: number) {
    const base = (x >> 2) + (y >> 2) * this.baseWidth;
    this.baseExcess[base] = Math.min(65535, this.baseExcess[base] + 1);
    const w = this.world;
    for (let d = 0; d < 4; d++) {
      const xx = x + (d === 0 ? -1 : d === 1 ? 1 : 0), yy = y + (d === 2 ? -1 : d === 3 ? 1 : 0);
      if (xx < 0 || yy < 0 || xx >= w.width || yy >= w.height) continue;
      const i = yy * w.width + xx;
      if (w.mat[i] === ACID && w.acidStrength[i] > 1) {
        w.acidStrength[i]--;
        this.baseExcess[base]--;
        s.dirty.touch(xx, yy);
        break;
      }
    }
  }

  chargeAt(x: number, y: number) {
    if (x < 0 || y < 0 || x >= this.world.width || y >= this.world.height) return 0;
    const w = this.world.width, i = Math.floor(y) * w + Math.floor(x);
    let charge = Math.abs(this.faces.get(i * 2)?.charge ?? 0) + Math.abs(this.faces.get(i * 2 + 1)?.charge ?? 0);
    if (x >= 1) charge += Math.abs(this.faces.get((i - 1) * 2)?.charge ?? 0);
    if (y >= 1) charge += Math.abs(this.faces.get((i - w) * 2 + 1)?.charge ?? 0);
    return charge / SCALE;
  }

  private component(i: number, electric?: ElectricField) {
    if (this.region[i]) return this.region[i];
    const w = this.world.width, token = i + 1;
    let size = 1, low = Infinity, high = -Infinity;
    this.queue[0] = i;
    this.region[i] = token;
    for (let h = 0; h < size; h++) {
      const p = this.queue[h], x = p % w;
      for (let d = 0; d < 4; d++) {
        if (d === 0 && !x || d === 1 && x + 1 === w) continue;
        const a = d === 0 ? p - 1 : d === 1 ? p + 1 : d === 2 ? p - w : p + w;
        if (a < 0 || a >= this.region.length || this.region[a]) continue;
        if (!isElectrolyte(this.world.mat[a])) {
          if (electric && isElectrode(this.world.mat[a])) {
            const voltage = electric.voltageAt(a % w, Math.floor(a / w));
            low = Math.min(low, voltage);
            high = Math.max(high, voltage);
          }
          continue;
        }
        this.region[a] = token;
        this.queue[size++] = a;
      }
    }
    this.electrodeSpan[token] = high > low ? high - low : 0;
    return token;
  }

  private terminalSpan(electric: ElectricField) {
    const w = this.world;
    let first = Infinity, last = -Infinity;
    for (let i = 0; i < w.size; i++) {
      const source = properties[w.mat[i]].fieldSource;
      if (source !== 'VOLTAGE' && source !== 'GROUND') continue;
      const v = electric.voltageAt(i % w.width, Math.floor(i / w.width));
      first = Math.min(first, v);
      last = Math.max(last, v);
    }
    return first < last ? last - first : 0;
  }

  private face(s: SimulationEngine, i: number, j: number, vertical: boolean, span: number, electric: ElectricField) {
    const w = this.world, a = w.mat[i], b = w.mat[j], key = i * 2 + Number(vertical);
    const forward = isElectrode(a) && isElectrolyte(b);
    if (!forward && !(isElectrode(b) && isElectrolyte(a))) { this.faces.delete(key); return; }
    const x = i % w.width, y = Math.floor(i / w.width);
    const electrode = forward ? i : j, parcel = forward ? j : i;
    const m = forward ? b : a, type = w.mat[electrode], p = properties[type];
    const galvanic = span === 0 && p.z > 0 && this.galvanic.anodeAt(electrode, parcel);
    const local = span > 0 ? this.electrodeSpan[this.component(parcel, electric)] : 0;
    const active = galvanic || local >= properties[m].decompositionVoltage;
    if (!active) { this.faces.delete(key); return; }
    const direction = forward ? 1 : -1, kind = m + 256 * type + Number(galvanic) * 65536;
    const iFace = direction * (vertical ? electric.currentY(x, y) : electric.currentX(x, y));
    const incoming = Math.round(iFace * SCALE);
    const stored = this.faces.get(key);
    if (incoming === 0 || galvanic && incoming < 0) return;
    const q = stored?.kind === kind ? stored : { electrode, parcel, kind, charge: 0 };
    q.charge = Math.max(-4 * SPLIT, Math.min(4 * SPLIT, q.charge + incoming));
    if (stored !== q) this.faces.set(key, q);
    if (galvanic) {
      if (q.charge < OXIDIZE * p.z) return;
      q.charge -= OXIDIZE * p.z;
      const ex = electrode % w.width, ey = Math.floor(electrode / w.width);
      w.reactAt(ex, ey, BRINE, true);
      s.dirty.touch(ex, ey);
      this.spentCharge += OXIDIZE * p.z;
      this.dissolvedParcels++;
    } else if (q.charge <= -SPLIT) this.cathodes.push(q);
    else if (q.charge >= SPLIT) this.anodes.push(q);
  }

  private igniteFlashes(s: SimulationEngine) {
    if (!this.hydrogenParcels) return;
    const w = this.world, width = w.width;
    for (let i = 0; i < w.size; i++) {
      if (w.mat[i] !== FIRE && w.mat[i] !== SPARK) continue;
      const x = i % width;
      if (x > 0 && properties[w.mat[i - 1]].flashPulse) s.chemistry.ignite(i - 1);
      if (x + 1 < width && properties[w.mat[i + 1]].flashPulse) s.chemistry.ignite(i + 1);
      if (i >= width && properties[w.mat[i - width]].flashPulse) s.chemistry.ignite(i - width);
      if (i + width < w.size && properties[w.mat[i + width]].flashPulse) s.chemistry.ignite(i + width);
    }
  }

  /** Integer charge is paired on the same liquid domain before the discrete products are released. */
  step(s: SimulationEngine, electric: ElectricField) {
    this.igniteFlashes(s);
    if (!electric.isPowered) return;
    const w = this.world, width = w.width, span = this.terminalSpan(electric);
    this.anodes.length = this.cathodes.length = 0;
    this.region.fill(0);
    for (let i = 0; i < w.size; i++) {
      if (i % width + 1 < width) this.face(s, i, i + 1, false, span, electric);
      if (i + width < w.size) this.face(s, i, i + width, true, span, electric);
    }
    if (!this.anodes.length || !this.cathodes.length) return;
    for (const a of this.anodes) {
      if (a.charge < SPLIT || !isElectrolyte(w.mat[a.parcel])) continue;
      const group = this.component(a.parcel);
      for (const c of this.cathodes) {
        if (c.charge > -SPLIT || !isElectrolyte(w.mat[c.parcel]) || this.component(c.parcel) !== group) continue;
        c.charge += SPLIT;
        a.charge -= SPLIT;
        const cx = c.parcel % width, cy = Math.floor(c.parcel / width);
        w.reactAt(cx, cy, HYDROGEN, true);
        s.dirty.touch(cx, cy);
        this.releaseBase(s, cx, cy);
        const x = a.parcel % width, y = Math.floor(a.parcel / width);
        const gas = s.atmosphere, index = (x >> 2) + (y >> 2) * gas.width, before = gas.oxygen[index];
        gas.oxygen[index] = Math.min(1, before + .05);
        const retained = gas.oxygen[index] - before;
        this.oxygenRetained += Math.min(16, Math.max(0, Math.round(retained * 320)));
        s.dirty.touch(x, y);
        this.waterParcels++;
        this.hydrogenParcels++;
        // Integer thirds of one grid-mass unit: H₂=2, half O₂=16, one water parcel=18.
        this.oxygenQuanta += 16;
        this.spentCharge += SPLIT;
        break;
      }
    }
  }
}

const active = new WeakMap<GridWorld, FaradaicChemistry>();
export const faradaicFor = (w: GridWorld) => active.get(w);
export function setElectrochemistry(w: GridWorld, enabled: boolean) {
  if (!enabled) { active.delete(w); return undefined; }
  const state = active.get(w) ?? new FaradaicChemistry(w);
  active.set(w, state);
  return state;
}
