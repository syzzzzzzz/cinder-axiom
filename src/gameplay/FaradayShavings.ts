import { DETACHED } from '../core/Acid';
import * as M from '../core/materials';
import type { SimulationEngine } from '../core/SimulationEngine';
import type { MagneticField } from '../physics/MagneticField';
import type { Player } from './Player';

// Three slots in the same 8px pole face. Never spawn inside a plug or scan beyond the pole to bypass a wall.
const slots = [800, 797, 803] as const;
const mouth = 660;
export type FlightEvent = 'attempt' | 'blocked' | 'launch' | 'substep' | 'outbound' | 'impact' | 'deposit' | 'return';
export class FaradayShavings {
  x = 800;
  y = 0;
  velocity = 0;
  pulled = false;
  lodged = false;
  onTrace?: (event: FlightEvent, x: number, y: number) => void;
  private trace(event: FlightEvent) { this.onTrace?.(event, this.x, this.y); }

  port(s: SimulationEngine) {
    const w = s.world;
    if (mouth + 4 >= w.height) return;
    for (const x of slots) {
      if (x >= w.width) continue;
      let clear = true;
      for (let y = mouth - 1; y <= mouth + 4; y++) {
        const m = w.mat[y * w.width + x];
        if (M.properties[m].phase === 'SOLID' || (y === mouth && m !== M.AIR)) { clear = false; break; }
      }
      if (clear) return x;
    }
  }
  launch(s: SimulationEngine) {
    this.trace('attempt');
    const x = this.port(s);
    if (!x) { this.trace('blocked'); return; }
    this.x = x; this.y = mouth; this.velocity = 1.1; this.pulled = this.lodged = false;
    this.trace('launch');
  }

  // Transfer exactly one payload into reachable air. A pellet is loose iron, not an extension of a stone wall.
  // If the contact cell filled mid-flight, retain the payload until a touching cell becomes available.
  private deposit(s: SimulationEngine) {
    const w = s.world, fy = Math.floor(this.y);
    for (const [dx, dy] of [[0, 0], [0, -1], [-1, 0], [1, 0], [0, 1]]) {
      const x = this.x + dx, y = fy + dy, i = y * w.width + x;
      if (x < 0 || x >= w.width || y < 0 || y >= w.height || w.mat[i] !== M.AIR) continue;
      if (!s.brush(x, y, 0, M.IRON, true)) continue;
      w.flags[i] |= DETACHED;
      this.onTrace?.('deposit', x, y);
      this.y = 0; this.lodged = false;
      return;
    }
  }

  advance(s: SimulationEngine, p: Player, field: MagneticField, damage: number) {
    if (this.lodged) { this.deposit(s); return false; }
    const w = s.world, x = this.x;
    const ay = field.kelvinY(x - 776, this.y - 632) * M.properties[M.IRON].chiM;
    this.velocity += Math.max(-.38, Math.min(.38, ay * .16)) + .015;
    if (this.velocity < 0) this.pulled = true;
    const n = Math.ceil(Math.abs(this.velocity));
    for (let i = 0; i < n; i++) {
      const prev = this.y, next = prev + this.velocity / n, y = Math.floor(next);
      this.onTrace?.('substep', x, next);
      const hit = x >= p.x && x < p.x + p.width && y >= p.y && y < p.y + p.height;
      const outside = x >= w.width || y < 0 || y >= w.height || y > 810;
      if (hit || outside || M.properties[w.mat[y * w.width + x]].phase === 'SOLID') {
        if (hit) p.hurt(damage, '感应碎片');
        this.trace('impact');
        this.lodged = true;
        this.deposit(s);
        return false;
      }
      this.y = next;
      if (prev < mouth + 1 && next >= mouth + 1) this.trace('outbound');
      if (this.pulled && this.y <= mouth - 1) {
        this.trace('return');
        this.y = 0;
        return true;
      }
    }
    return false;
  }
  restore(x = 800, lodged = false) {
    if (!slots.some(lane => lane === x) || typeof lodged !== 'boolean' || (lodged && !this.y)) {
      throw RangeError('Invalid Faraday shaving');
    }
    this.x = x; this.lodged = lodged;
  }
}
