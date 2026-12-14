import { markCrackedStone } from './TerrainHardness';
import { GridWorld } from './GridWorld';
import { AIR, SOLID, phase } from './materials';

interface Seal {
  x: number;
  y: number;
  width: number;
  height: number;
  open: boolean;
  armed: number;
}
export class Breaches {
  readonly seals: Seal[] = [];
  readonly recentBreaches: { x: number; y: number; tick: number }[] = [];
  private cursor = 0;
  constructor(private w: GridWorld) {}
  reset() {
    this.seals.length = this.recentBreaches.length = this.cursor = 0;
  }
  register(x: number, y: number, width: number, height: number) {
    markCrackedStone(this.w, x, y, width, height);
    const seal = { x, y, width, height, open: false, armed: -Infinity };
    seal.open = this.opening(seal) !== undefined;
    this.seals.push(seal);
  }
  private opening(s: Seal) {
    // A through-column must be physically open. Melting, burning and being hit
    // only on the upper face do not count until the last solid cell gives way.
    const w = this.w;
    for (let x = s.x; x < s.x + s.width; x++) {
      let pass = true;
      for (let y = s.y; y < s.y + s.height; y++) {
        const m = w.mat[y * w.width + x];
        if (m !== AIR && phase[m] === SOLID) {
          pass = false;
          break;
        }
      }
      if (pass) return x;
    }
  }
  arm(x: number, y: number, r: number, tick: number) {
    for (const s of this.seals) {
      const dx = Math.max(s.x - x, 0, x - (s.x + s.width - 1)),
        dy = Math.max(s.y - y, 0, y - (s.y + s.height - 1));
      if (dx * dx + dy * dy <= r * r && !s.open) s.armed = tick;
    }
  }
  update(tick: number) {
    for (const s of this.seals) {
      // Once open, the structural breach cannot be harvested again.
      if (s.open) continue;
      const x = this.opening(s);
      if (x === undefined) continue;
      s.open = true;
      if (tick - s.armed > 480) continue;
      this.recentBreaches[this.cursor] = { x, y: s.y + s.height - 1, tick };
      this.cursor = (this.cursor + 1) % 16;
    }
  }
  qualifies(x: number, y: number, tick: number) {
    this.update(tick);
    return this.recentBreaches.some((b) => tick - b.tick <= 480 && y > b.y && Math.abs(b.x - x) <= 120);
  }
}
