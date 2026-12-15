import type { GridWorld } from '../core/GridWorld';
import { properties } from '../core/materials';
import type { FieldBounds } from './MagneticFieldEddy';

const PORT_V = 1, PORT_G = 2, MAGNET = 4, WIRE = 8;
const mask = Uint8Array.from(properties, p =>
  (p.fieldSource === 'VOLTAGE' ? PORT_V : p.fieldSource === 'GROUND' ? PORT_G : 0) |
  (p.fieldSource === 'AC_COIL' || p.remanence.some(Boolean) ? MAGNET : 0) | (p.sigma > 0 ? WIRE : 0));
const srcMask = mask.map(m => m & ~WIRE);
const wireMask = mask;

export class ElectromagneticSources {
  private readonly portSet = new Set<number>();
  private readonly magnetSet = new Set<number>();
  private readonly ordered: number[] = [];
  private voltages = 0;
  private grounds = 0;
  private portsDirty = true;
  private boundsDirty = true;
  private wires = false;
  private readonly base: FieldBounds = { left: 0, top: 0, right: 0, bottom: 0 };

  constructor(private readonly w: GridWorld,
    private readonly circuitChange: (i: number, a: number, b: number) => void) {
    const { mat } = w;
    for (let i = 0; i < mat.length; i++) {
      if (srcMask[mat[i]]) this.change(i, 0, mat[i]);
    }
    w.materialPopulationChange = this.change;
    w.materialPopulationMask = srcMask;
  }

  readonly change = (i: number, from: number, to: number) => {
    const before = mask[from], after = mask[to];
    if ((before ^ after) & (PORT_V | PORT_G)) {
      this.voltages += Number(!!(after & PORT_V)) - Number(!!(before & PORT_V));
      this.grounds += Number(!!(after & PORT_G)) - Number(!!(before & PORT_G));
      if (after & (PORT_V | PORT_G)) this.portSet.add(i);
      else this.portSet.delete(i);
      this.portsDirty = true;
    }
    if ((before ^ after) & MAGNET) {
      if (after & MAGNET) this.magnetSet.add(i);
      else this.magnetSet.delete(i);
      this.boundsDirty = true;
    }
    if (this.wires || (before ^ after) & (PORT_V | PORT_G)) this.circuitChange(i, from, to);
  };

  get count() { return this.portSet.size + this.magnetSet.size; }
  shouldElectrify(overrides: boolean) {
    return this.voltages > 0 && this.grounds > 0 || overrides && this.portSet.size >= 2;
  }
  get ports() {
    if (this.portsDirty) {
      this.ordered.length = 0;
      for (const index of this.portSet) this.ordered.push(index);
      this.ordered.sort(numeric);
      this.portsDirty = false;
    }
    return this.ordered;
  }
  get hasMagnets() { return this.magnetSet.size > 0; }
  get magneticBounds() {
    if (this.boundsDirty) {
      const { width, height } = this.w, b = this.base;
      b.left = width; b.top = height; b.right = b.bottom = -1;
      for (const i of this.magnetSet) {
        const x = i % width, y = (i / width) | 0;
        b.left = Math.min(b.left, x); b.right = Math.max(b.right, x);
        b.top = Math.min(b.top, y); b.bottom = Math.max(b.bottom, y);
      }
      this.boundsDirty = false;
    }
    return this.magnetSet.size ? this.base : undefined;
  }
  watchWires(enabled: boolean) {
    if (enabled === this.wires) return;
    this.wires = enabled;
    this.w.materialPopulationMask = enabled ? wireMask : srcMask;
  }
  dispose() {
    if (this.w.materialPopulationChange !== this.change) return;
    this.w.materialPopulationChange = undefined;
    this.w.materialPopulationMask = undefined;
  }
}

function numeric(a: number, b: number) { return a - b; }
