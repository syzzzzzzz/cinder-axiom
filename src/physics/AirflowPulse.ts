import type { AirflowGrid } from './AirflowGrid';

const SLOTS = 4;
const SPEED = 4;

/**
 * A bounded, per-tick game pressure front on top of the incompressible projection.
 * Travel time follows connected open cells, not Euclidean distance through masonry.
 */
export class AirflowPulse {
  private readonly x = new Float32Array(SLOTS);
  private readonly y = new Float32Array(SLOTS);
  private readonly extent = new Uint8Array(SLOTS);
  private readonly age = new Int16Array(SLOTS).fill(-1);
  readonly blast: Uint8Array;
  private readonly kinds = new Uint8Array(SLOTS);
  private readonly power = new Float32Array(SLOTS);
  private readonly queue: Int32Array;
  private readonly seen: Uint32Array;
  private readonly hops: Uint8Array;
  private readonly dirX: Int8Array;
  private readonly dirY: Int8Array;
  private serial = 0;
  private slot = 0;
  private liveBlast?: boolean;
  constructor(n: number) {
    this.blast = new Uint8Array(n);
    this.queue = new Int32Array(n);
    this.seen = new Uint32Array(n);
    this.hops = new Uint8Array(n);
    this.dirX = new Int8Array(n);
    this.dirY = new Int8Array(n);
  }
  get hasBlast() {
    if (this.liveBlast !== undefined) return this.liveBlast;
    if (this.slot === 0) return this.liveBlast = false;
    for (let s = 0; s < SLOTS; s++) if (this.kinds[s] && this.age[s] >= 0) return this.liveBlast = true;
    return this.liveBlast = false;
  }
  clear() {
    this.age.fill(-1); this.blast.fill(0);
    this.liveBlast = false;
  }
  add(x: number, y: number, radius: number, power: number, blast = false) {
    const s = this.slot++ % SLOTS;
    this.liveBlast = undefined;
    this.kinds[s] = +blast;
    this.x[s] = x;
    this.y[s] = y;
    this.extent[s] = Math.max(12, Math.min(66, 9 + radius * 2));
    this.power[s] = Math.min(12, 5 * power + radius * 0.09);
    this.age[s] = 0;
  }
  step(g: AirflowGrid) {
    this.blast.fill(0);
    this.liveBlast = undefined;
    for (let s = 0; s < SLOTS; s++) {
      if (this.age[s] < 0) continue;
      const t = this.age[s]++,
        range = this.extent[s];
      const lo = Math.max(0, (t - 2) * SPEED),
        hi = Math.min(range, (t + 1) * SPEED);
      if (lo > range) {
        this.age[s] = -1;
        continue;
      }
      this.front(g, s, lo, hi);
    }
  }
  private front(g: AirflowGrid, s: number, lo: number, hi: number) {
    const w = g.width,
      h = g.height,
      wall = g.solidMask;
    const x = (Math.floor(this.x[s]) - g.originX) >> 2;
    const y = (Math.floor(this.y[s]) - g.originY) >> 2;
    if (x < 1 || y < 1 || x >= w - 1 || y >= h - 1) return;
    const seed = x + y * w;
    this.serial = (this.serial + 1) >>> 0;
    if (!this.serial) {
      this.seen.fill(0);
      this.serial = 1;
    }
    const seen = this.seen,
      queue = this.queue,
      hops = this.hops,
      serial = this.serial;
    queue[0] = seed;
    hops[seed] = 0;
    seen[seed] = serial;
    let count = 1;
    for (let read = 0; read < count; read++) {
      const i = queue[read],
        d = hops[i],
        px = i % w,
        py = (i / w) | 0;
      if (d >= lo && !wall[i]) {
        const magnitude = this.power[s] * (1 - d / (this.extent[s] + 1));
        g.pulse[i] = Math.min(30, g.pulse[i] + magnitude);
        if (d > 0) {
          if (this.kinds[s]) this.blast[i] = 1;
          // Use unobstructed predecessor directions for a fan, or a single open edge at a bend.
          let ux = 0,
            uy = 0;
          if (seen[i - 1] === serial && hops[i - 1] < d) ux++;
          if (seen[i + 1] === serial && hops[i + 1] < d) ux--;
          if (seen[i - w] === serial && hops[i - w] < d) uy++;
          if (seen[i + w] === serial && hops[i + w] < d) uy--;
          if (ux === 0 && uy === 0) {
            ux = this.dirX[i];
            uy = this.dirY[i];
          }
          const f = magnitude * (ux && uy ? 0.7071 : 1);
          if (!wall[i + 1]) g.vx[i] = Math.max(-12, Math.min(12, g.vx[i] + f * ux));
          if (!wall[i + w]) g.vy[i] = Math.max(-12, Math.min(12, g.vy[i] + f * uy));
        }
      }
      if (d === hi) continue;
      for (let k = 0; k < 4; k++) {
        const dx = k === 0 ? -1 : k === 1 ? 1 : 0;
        const dy = k === 2 ? -1 : k === 3 ? 1 : 0;
        const xx = px + dx,
          yy = py + dy;
        if (xx < 1 || yy < 1 || xx >= w - 1 || yy >= h - 1) continue;
        const j = yy * w + xx;
        if (seen[j] === serial || wall[j]) continue;
        seen[j] = serial;
        hops[j] = d + 1;
        this.dirX[j] = dx;
        this.dirY[j] = dy;
        queue[count++] = j;
      }
    }
  }
}
