import { GridWorld } from '../core/GridWorld';
import * as M from '../core/materials';
import { ElectricField } from '../physics/ElectricField';
import { MagneticField } from '../physics/MagneticField';
import { GalvanicInterfaces } from '../physics/GalvanicInterfaces';

/** Fine material window with insulating boundary. No reference to the full-world EM operator. */
export class PhysicalVaultFields {
  readonly local = new GridWorld(48, 48);
  readonly electric = new ElectricField(this.local);
  readonly passive = new GalvanicInterfaces(this.local);
  readonly magnetic = new MagneticField(this.local);
  private readonly queue = new Uint16Array(48 * 48);
  private readonly visited = new Uint8Array(48 * 48);

  constructor() {
    this.magnetic.coilPeriod = 8;
    this.magnetic.coilAmplitude = 16;
    this.electric.setVoltage(12, 26, 5100);
  }

  read(w: GridWorld, ox: number, oy: number) {
    const t = this.local.mat;
    for (let j = 0; j < 48; j++) {
      const from = (oy + j) * w.width + ox;
      for (let i = 0; i < 48; i++) t[j * 48 + i] = w.mat[from + i];
    }
    return t;
  }

  /** Exact four-connected test. Molten solder is conductive until it drains. */
  connected(start: number, end: number, electrical: boolean) {
    const mat = this.local.mat;
    return this.flood(start, end, electrical, i => mat[i]);
  }
  /** Read the live world without touching the local solver grid; scratch visitation is not physical state. */
  connectedAt(w: GridWorld, ox: number, oy: number, start: number, end: number) {
    return this.flood(start, end, true, i => w.mat[(oy + Math.floor(i / 48)) * w.width + ox + i % 48]);
  }
  private flood(start: number, end: number, electrical: boolean, sample: (i: number) => number) {
    const q = this.queue, visited = this.visited;
    visited.fill(0);
    let n = 1;
    q[0] = start;
    visited[start] = 1;
    for (let i = 0; i < n; i++) {
      const p = q[i];
      if (p === end) return true;
      for (let d = 0; d < 4; d++) {
        if (d === 0 && p % 48 === 0 || d === 1 && p % 48 === 47) continue;
        const k = p + (d === 0 ? -1 : d === 1 ? 1 : d === 2 ? -48 : 48);
        if (k < 0 || k >= 48 * 48 || visited[k]) continue;
        const m = M.properties[sample(k)];
        if (electrical ? m.sigma <= 0 : !m.loadBearing) continue;
        q[n++] = k;
        visited[k] = 1;
      }
    }
    return false;
  }
}
