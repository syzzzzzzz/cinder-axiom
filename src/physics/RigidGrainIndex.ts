import type { RigidBody2D } from './RigidBody2D';

/** Exact inverse pose at a cell centre. Holes in a vessel remain traversable. */
export function containsGrain(b: RigidBody2D, width: number, dx: number, dy: number, c: number, s: number) {
  const x = Math.floor(b.originX + c*dx + s*dy);
  const y = Math.floor(b.originY - s*dx + c*dy);
  return x >= 0 && x < width && b.mask.has(y*width + x);
}

/** Disposable broad phase: one bit per body per 16px tile, rebuilt lazily after a pose change. */
export class RigidGrainIndex {
  private readonly cols: number;
  private readonly rows: number;
  private readonly words: number;
  private readonly tiles: Uint32Array;
  stale = true;
  constructor(private width: number, height: number, capacity: number) {
    this.cols = Math.ceil(width / 16);
    this.rows = Math.ceil(height / 16);
    this.words = Math.ceil(capacity / 32);
    this.tiles = new Uint32Array(this.cols * this.rows * this.words);
  }
  private refresh(bodies: RigidBody2D[]) {
    this.tiles.fill(0);
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i], r = b.radius;
      const x0 = Math.max(0, (b.x-r) >> 4), x1 = Math.min(this.cols-1, (b.x+r) >> 4);
      const y0 = Math.max(0, (b.y-r) >> 4), y1 = Math.min(this.rows-1, (b.y+r) >> 4);
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        this.tiles[(y*this.cols+x)*this.words + (i >> 5)] |= 1 << (i & 31);
      }
    }
    this.stale = false;
  }
  covers(bodies: RigidBody2D[], x: number, y: number) {
    if (this.stale) this.refresh(bodies);
    const base = ((y >> 4)*this.cols + (x >> 4))*this.words;
    for (let word = 0; word*32 < bodies.length; word++) {
      let bits = this.tiles[base + word];
      while (bits) {
        const b = bodies[word*32 + 31 - Math.clz32(bits & -bits)];
        const dx = x + .5 - b.x, dy = y + .5 - b.y;
        if (dx*dx + dy*dy <= b.radius*b.radius && containsGrain(b,this.width,dx,dy,b.cos,b.sin)) return true;
        bits &= bits - 1;
      }
    }
    return false;
  }
}
