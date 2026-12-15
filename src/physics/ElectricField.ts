import type { GridWorld } from '../core/GridWorld';
import { AIR, properties } from '../core/materials';
import { ElectricFieldStencil } from './ElectricFieldStencil';

const sigma = Float64Array.from(properties, p => p.sigma);
const terminals = properties.filter(p => p.fieldSource === 'VOLTAGE' || p.fieldSource === 'GROUND');
const isPort = Uint8Array.from(properties, p => Number(terminals.includes(p)));
const voltage = Float64Array.from(properties, p => p.fieldSource === 'VOLTAGE' ? 12 : 0);
const MAX_INPUT = 65536;

function valid(ok: unknown): asserts ok {
  if (!ok) throw new RangeError('Electric field: invalid address or value');
}

/** Quasistatic resistive network. No conduction or heat is produced across an open connection. */
export class ElectricField {
  private readonly overrides = new Map<number, number>();
  private readonly emf = new Map<number, number>();
  private readonly overlay = new Map<number, number>();
  private readonly index: Int32Array;
  private readonly pixels: Int32Array;
  private readonly roots: number[] = [];
  private count = 0;
  private stencil?: ElectricFieldStencil;
  private previous?: Uint8Array;
  private warm?: Float64Array;
  private changed = true;
  private performed = 0;
  private powered = false;
  private readonly width: number;
  private readonly height: number;

  constructor(private readonly world: GridWorld, private readonly module?: WebAssembly.Module | null) {
    this.width = world.width;
    this.height = world.height;
    this.index = new Int32Array(world.size);
    this.pixels = new Int32Array(world.size + 1);
  }

  get hasDrive() { return this.emf.size > 0; }
  get hasVoltageOverrides() { return this.overrides.size > 0; }
  get dirtyCircuit() { return this.changed; }

  restoreIndexedCache(ports: readonly number[], dirty: boolean, powered: boolean) {
    this.changed = dirty;
    this.powered = powered;
    this.roots.length = 0;
    for (const port of ports) this.roots.push(port);
  }

  /** A conductor can only change an anchored network by touching its current component. */
  terrainChanged(i: number, from: number, to: number) {
    if (this.changed) return;
    if (isPort[from] || isPort[to]) { this.changed = true; return; }
    if (sigma[from] === sigma[to] && !(this.overlay.size && (from === AIR || to === AIR))) return;
    const { width, index } = this, x = i % width;
    if (index[i] || x && index[i - 1] || x < width - 1 && index[i + 1] ||
        i >= width && index[i - width] || i + width < index.length && index[i + width])
      this.changed = true;
    // A submerged pair of EMF electrodes can become live outside the former component.
    if (!this.changed && this.emf.size && (this.emf.has(i * 2) || this.emf.has(i * 2 + 1) ||
        x && this.emf.has((i - 1) * 2) || i >= width && this.emf.has((i - width) * 2 + 1))) this.changed = true;
  }
  get isPowered() { return this.powered; }
  get backend() { return this.stencil?.coarse.backend ?? 'ts'; }
  get sweeps() { return this.performed; }
  get residual() { return this.stencil?.residual ?? 0; }
  get activePixels() { return this.count; }

  private address(x: number, y: number) {
    valid(Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < this.width && y < this.height);
    return x + y * this.width;
  }

  private lookup(x: number, y: number) {
    if (!(x >= 0 && y >= 0 && x < this.width && y < this.height)) return 0;
    return this.index[Math.floor(x) + Math.floor(y) * this.width];
  }

  voltageAt(x: number, y: number) { return this.stencil?.voltage[this.lookup(x, y)] ?? 0; }
  currentX(x: number, y: number) { return this.stencil?.ix[this.lookup(x, y)] ?? 0; }
  currentY(x: number, y: number) { return this.stencil?.iy[this.lookup(x, y)] ?? 0; }
  heatAt(x: number, y: number) { return this.stencil?.heat[this.lookup(x, y)] ?? 0; }

  hasCurrentAt(i: number) {
    const k = this.index[i];
    return k !== 0 && !!this.stencil && !!(this.stencil.ix[k] || this.stencil.iy[k]);
  }

  terminalSpan() {
    let lo = Infinity, hi = -Infinity;
    for (const i of this.roots) {
      if (!isPort[this.world.mat[i]]) continue;
      const v = this.stencil?.voltage[this.index[i]] ?? 0;
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    return hi > lo ? hi - lo : 0;
  }

  forEachHeatingCell(visit: (x: number, y: number, energy: number) => void) {
    const s = this.stencil;
    if (!s) return;
    for (let k = 1; k <= this.count; k++) if (s.heat[k] > 0) {
      const i = this.pixels[k];
      visit(i % this.width, Math.floor(i / this.width), s.heat[k]);
    }
  }

  /** An override changes a terminal, never turns empty air into a battery. */
  setVoltage(x: number, y: number, value: number) {
    const i = this.address(x, y);
    valid(Number.isFinite(value) && Math.abs(value) <= MAX_INPUT);
    if (this.overrides.get(i) === value) return;
    this.overrides.set(i, value);
    this.changed = true;
  }

  /** Optional electrochemical interface EMF in the positive coordinate direction. */
  setFaceEmf(x: number, y: number, axis: 'x' | 'y', value: number) {
    const i = this.address(x, y);
    valid(axis === 'x' ? x + 1 < this.width : axis === 'y' && y + 1 < this.height);
    valid(Number.isFinite(value) && Math.abs(value) <= MAX_INPUT);
    const key = i * 2 + Number(axis === 'y');
    if ((this.emf.get(key) ?? 0) === value) return;
    if (value) this.emf.set(key, value);
    else this.emf.delete(key);
    this.changed = true;
  }

  clearFaceEmfs() {
    if (this.emf.size) { this.emf.clear(); this.changed = true; }
  }

  /** Per-step rigid raster. The overlay never overwrites a fine dielectric or the actual world. */
  setConductor(i: number, value: number) {
    valid(Number.isInteger(i) && i >= 0 && i < this.index.length);
    valid(Number.isFinite(value) && value >= 0 && value <= MAX_INPUT);
    if (this.world.mat[i] !== AIR || this.overlay.get(i) === value) return;
    if (value) this.overlay.set(i, value);
    else this.overlay.delete(i);
    this.changed = true;
  }

  clearConductors() {
    if (this.overlay.size) { this.overlay.clear(); this.changed = true; }
  }

  private conductivity(i: number) {
    const m = this.world.mat[i];
    return m === AIR && this.overlay.size ? this.overlay.get(i) ?? 0 : sigma[m];
  }

  private visit(i: number) {
    if (this.index[i] || !this.conductivity(i)) return;
    this.pixels[++this.count] = i;
    this.index[i] = this.count;
  }

  private clearNodes() {
    for (let k = 1; k <= this.count; k++) this.index[this.pixels[k]] = 0;
    this.count = 0;
  }

  private ensureStencil() {
    const n = this.count;
    if (!this.stencil || n > this.stencil.count) {
      const capacity = Math.min(this.index.length, 2 ** Math.ceil(Math.log2(Math.max(64, n))));
      this.stencil = new ElectricFieldStencil(capacity, this.width, this.height, this.pixels, this.index, this.module);
    }
    return this.stencil;
  }

  /** A port index list lets a source-tracking host avoid scanning the fine world. */
  step(sourceIndices?: ArrayLike<number>) {
    const { world: w, width, roots, emf } = this;
    valid(w.width === width && w.height === this.height);
    this.performed = 0;
    const mat = w.mat;
    if (sourceIndices && !this.changed) return;
    roots.length = 0;
    if (sourceIndices) {
      for (let i = 0; i < sourceIndices.length; i++) {
        const a = sourceIndices[i];
        if (isPort[mat[a]]) roots.push(a);
      }
    } else {
      for (const p of terminals) {
        for (let i = mat.indexOf(p.id); i >= 0; i = mat.indexOf(p.id, i + 1)) roots.push(i);
      }
    }
    if (emf.size) for (const face of emf.keys()) {
      const a = face >> 1, b = a + (face & 1 ? width : 1);
      if (this.conductivity(a) && this.conductivity(b)) roots.push(a);
    }
    if (!roots.length) {
      this.powered = false;
      this.clearNodes();
      this.changed = true;
      if (this.stencil) this.stencil.residual = 0;
      return;
    }
    if (!this.changed && this.previous) {
      let i = 0;
      for (; i < mat.length; i++) {
        const a = this.previous[i], b = mat[i];
        if (a !== b && (sigma[a] || sigma[b] || (this.overlay.size && (a === AIR || b === AIR)))) break;
      }
      if (i === mat.length) return;
    }
    roots.sort(numeric);
    if (this.count && this.stencil) {
      const warm = this.warm ??= new Float64Array(w.size);
      warm.fill(NaN);
      for (let k = 1; k <= this.count; k++) warm[this.pixels[k]] = this.stencil.voltage[k];
    } else this.warm?.fill(NaN);
    this.clearNodes();
    for (const i of roots) {
      if (this.index[i]) continue;
      const first = this.count + 1;
      this.visit(i);
      for (let k = first; k <= this.count; k++) {
        const a = this.pixels[k], x = a % width;
        if (x > 0) this.visit(a - 1);
        if (x + 1 < width) this.visit(a + 1);
        if (a >= width) this.visit(a - width);
        if (a + width < mat.length) this.visit(a + width);
      }
    }
    const s = this.ensureStencil();
    const powered = this.powered = this.bindComponents(s);
    if (powered) {
      s.assemble(width, this.count, emf);
      s.solve(this.count, this.warm);
      s.currents(this.count, emf);
      this.performed = s.sweeps;
    } else {
      s.ix.fill(0); s.iy.fill(0); s.heat.fill(0);
      s.residual = 0;
    }
    if (!sourceIndices) {
      this.previous ??= new Uint8Array(mat.length);
      this.previous.set(mat);
    }
    this.changed = false;
  }

  private bindComponents(s: ElectricFieldStencil) {
    let powered = false;
    const { width, pixels, index, world: w } = this;
    for (let first = 1; first <= this.count;) {
      let voltageLo = Infinity, voltageHi = -Infinity, active = false, last = first;
      for (let k = first; k <= last; k++) {
        const i = pixels[k], m = w.mat[i], x = i % width;
        s.fixed[k] = isPort[m];
        s.sigma[k] = this.conductivity(i);
        if (s.fixed[k]) {
          const v = s.voltage[k] = this.overrides.get(i) ?? voltage[m];
          voltageLo = Math.min(voltageLo, v);
          voltageHi = Math.max(voltageHi, v);
        }
        if (x + 1 < width && index[i + 1]) {
          last = Math.max(last, index[i + 1]);
          if (this.emf.has(i * 2)) active = true;
        }
        if (x) last = Math.max(last, index[i - 1]);
        if (i >= width) last = Math.max(last, index[i - width]);
        if (i + width < index.length && index[i + width]) {
          last = Math.max(last, index[i + width]);
          if (this.emf.has(i * 2 + 1)) active = true;
        }
      }
      if (active || voltageLo < voltageHi) {
        powered = true;
        if (voltageLo === Infinity) { s.fixed[first] = 1; s.voltage[first] = 0; }
      } else {
        for (let k = first; k <= last; k++) { s.fixed[k] = 1; s.voltage[k] = voltageLo; }
      }
      first = last + 1;
    }
    return powered;
  }

  snapshot() {
    const n = this.count;
    const bytes = new Uint8Array(20 + 12 * (this.overrides.size + this.emf.size) + 36 * n);
    const v = new DataView(bytes.buffer);
    v.setUint32(0, this.width, true);
    v.setUint32(4, this.height, true);
    v.setUint32(8, this.overrides.size, true);
    v.setUint32(12, this.emf.size, true);
    v.setUint32(16, n, true);
    let at = 20;
    for (const entries of [this.overrides, this.emf]) for (const key of [...entries.keys()].sort(numeric)) {
      v.setUint32(at, key, true);
      v.setFloat64(at + 4, entries.get(key)!, true);
      at += 12;
    }
    if (this.stencil) for (let k = 1; k <= n; k++) {
      v.setUint32(at, this.pixels[k], true);
      at += 4;
      for (const lane of [this.stencil.voltage, this.stencil.ix, this.stencil.iy, this.stencil.heat]) {
        v.setFloat64(at, lane[k], true);
        at += 8;
      }
    }
    return bytes;
  }

  /** Inputs and probe outputs are persisted; overlays, solver scratch and acceleration caches are rebuilt. */
  restore(bytes: Uint8Array) {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    valid(bytes.byteLength >= 20 && v.getUint32(0, true) === this.width && v.getUint32(4, true) === this.height);
    const ports = v.getUint32(8, true), faces = v.getUint32(12, true), n = v.getUint32(16, true);
    valid(ports <= this.index.length && faces <= 2 * this.index.length && n <= this.index.length);
    valid(bytes.byteLength === 20 + 12 * (ports + faces) + 36 * n);
    let at = 20;
    const inputs = [new Map<number, number>(), new Map<number, number>()];
    for (const [kind, entries] of inputs.entries()) {
      const count = kind ? faces : ports;
      let previous = -1;
      for (let j = 0; j < count; j++) {
        const key = v.getUint32(at, true), value = v.getFloat64(at + 4, true);
        valid(key > previous && Number.isFinite(value) && Math.abs(value) <= MAX_INPUT);
        if (kind) {
          const a = key >> 1;
          valid(key < this.index.length * 2 && value !== 0);
          valid(key & 1 ? a + this.width < this.index.length : a % this.width + 1 < this.width);
        } else valid(key < this.index.length);
        previous = key;
        entries.set(key, value);
        at += 12;
      }
    }
    const seen = new Set<number>();
    for (let k = 0; k < n; k++) {
      const a = v.getUint32(at + 36 * k, true);
      valid(a < this.index.length && !seen.has(a));
      seen.add(a);
      for (let i = 0; i < 4; i++) {
        const value = v.getFloat64(at + 36 * k + 4 + 8 * i, true);
        valid(Number.isFinite(value) && (i !== 3 || value >= 0 && value <= 4));
      }
    }
    this.clearNodes();
    this.clearConductors();
    this.overrides.clear();
    this.emf.clear();
    for (const [i, value] of inputs[0]) this.overrides.set(i, value);
    for (const [i, value] of inputs[1]) this.emf.set(i, value);
    this.count = n;
    this.powered = false;
    if (n) {
      const s = this.ensureStencil();
      for (let k = 1; k <= n; k++) {
        const a = this.pixels[k] = v.getUint32(at, true);
        this.index[a] = k;
        at += 4;
        for (const lane of [s.voltage, s.ix, s.iy, s.heat]) {
          lane[k] = v.getFloat64(at, true);
          if (lane === s.heat && lane[k] > 0) this.powered = true;
          at += 8;
        }
      }
    }
    this.changed = true;
    this.performed = 0;
  }
}

function numeric(a: number, b: number) { return a - b; }
