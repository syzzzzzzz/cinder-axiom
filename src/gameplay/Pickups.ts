import type { SimulationEngine } from '../core/SimulationEngine';
import { AIR, SPARK, LIQUID, phase, POWDER, SOLID } from '../core/materials';

type Receiver = { x: number; y: number; width: number; height: number; dead?: boolean };
const CAP = 256;
const blocked = (m: Uint8Array, W: number, H: number, x: number, y: number) => {
  if (x < 0 || y < 0 || x >= W || y >= H) return true;
  const id = m[(y | 0) * W + (x | 0)];
  return id !== AIR && id !== SPARK && (phase[id] === SOLID || phase[id] === POWDER);
};

/** Packed one-pixel collision bodies. Only physically collected value enters the wallet. */
export class Pickups {
  readonly x = new Float32Array(CAP);
  readonly y = new Float32Array(CAP);
  readonly vx = new Float32Array(CAP);
  readonly vy = new Float32Array(CAP);
  readonly value = new Uint32Array(CAP);
  private readonly spin = new Uint8Array(CAP);
  private active = 0;
  private wallet = 0;
  private clock = 0;
  private seed = 1;
  get count() {
    return this.active;
  }
  get gold() {
    return this.wallet;
  }
  reset(seed = 'gold') {
    this.active = this.wallet = this.clock = 0;
    this.seed = 2166136261;
    for (let i = 0; i < seed.length; i++)
      this.seed = Math.imul(this.seed ^ seed.charCodeAt(i), 16777619) >>> 0;
  }
  private rand() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }
  drop(x: number, y: number, baseCount: number, env: boolean | 1 | 2 | 3, unitValue = 1) {
    const n =
      Math.max(3, Math.min(6, Math.floor(baseCount))) * (typeof env === 'number' ? env : env ? 2 : 1);
    const amount = Math.max(1, Math.floor(unitValue));
    for (let j = 0; j < n; j++) {
      if (this.active === CAP) {
        // At saturation conserve the entire bounty in the nearest visible nugget.
        let nearest = 0,
          d = Infinity;
        for (let i = 0; i < CAP; i++) {
          const ds = (x - this.x[i]) ** 2 + (y - this.y[i]) ** 2;
          if (ds < d) {
            nearest = i;
            d = ds;
          }
        }
        this.value[nearest] += (n - j) * amount;
        break;
      }
      const i = this.active++;
      this.x[i] = Math.max(0, x);
      this.y[i] = Math.max(0, y);
      this.vx[i] = ((j + this.rand()) / n) * 3.2 - 1.6;
      this.vy[i] = -1.35 - this.rand() * 1.8;
      this.spin[i] = (this.rand() * 64) | 0;
      this.value[i] = amount;
    }
  }
  private take(i: number) {
    this.wallet += this.value[i];
    const k = --this.active;
    for (const a of [this.x, this.y, this.vx, this.vy, this.value, this.spin]) a[i] = a[k];
  }
  step(sim: SimulationEngine, p: Receiver) {
    const { width: W, height: H } = sim.world;
    const mat = sim.world.mat,
      px = p.x + p.width * 0.5,
      py = p.y + p.height * 0.5;
    this.clock++;
    for (let i = this.active - 1; i >= 0; i--) {
      let x = this.x[i],
        y = this.y[i],
        vx = this.vx[i],
        vy = this.vy[i];
      const dx = px - x,
        dy = py - y,
        dist = Math.hypot(dx, dy);
      const wet = phase[mat[(y | 0) * W + (x | 0)]] === LIQUID;
      if (!p.dead && dist <= 24) {
        if (dist <= 2.5) {
          this.take(i);
          continue;
        }
        vx = vx * 0.72 + (0.98 * dx) / dist;
        vy = vy * 0.72 + (0.98 * dy) / dist;
      } else {
        vx *= wet ? 0.89 : 0.998;
        vy = Math.min(wet ? 1.05 : 4.5, vy * (wet ? 0.9 : 1) + (wet ? 0.09 : 0.13));
      }
      const steps = Math.max(1, Math.ceil(Math.max(Math.abs(vx), Math.abs(vy)) / 0.65));
      for (let j = 0; j < steps; j++) {
        const nx = x + vx / steps;
        if (!blocked(mat, W, H, nx, y)) x = nx;
        else vx = -vx * 0.23;
        const ny = y + vy / steps;
        if (!blocked(mat, W, H, x, ny)) y = ny;
        else {
          if (vy > 0) {
            vx *= 0.85;
            vy = vy > 0.64 ? -vy * 0.23 : 0;
          } else vy = -vy * 0.17;
        }
      }
      this.x[i] = x;
      this.y[i] = y;
      this.vx[i] = Math.abs(vx) < 0.012 ? 0 : vx;
      this.vy[i] = vy;
    }
  }
  forEachGlow(fn: (x: number, y: number, r: number, g: number, b: number) => void) {
    for (let i = 0; i < this.active; i++) fn(this.x[i] | 0, this.y[i] | 0, 124, 83, 15);
  }
  draw(ctx: CanvasRenderingContext2D, t = this.clock) {
    for (let i = 0; i < this.active; i++) {
      const x = this.x[i] | 0,
        y = this.y[i] | 0,
        wide = (((t + this.spin[i]) >> 3) & 3) !== 1;
      ctx.fillStyle = '#874817';
      ctx.fillRect(x - 1, y, wide ? 3 : 2, 2);
      ctx.fillStyle = '#f8bc38';
      ctx.fillRect(x - 1, y - 1, wide ? 3 : 1, 2);
      ctx.fillStyle = '#fff2a4';
      ctx.fillRect(x - 1, y - 1, 1, 1);
    }
  }
}
