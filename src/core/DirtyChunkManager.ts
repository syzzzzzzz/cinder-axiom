import { ChunkGrid } from './ChunkGrid';
import { W, H, CH } from './materials';
import { checkDimensions } from './GridDimensions';
/** Inclusive world-pixel bounds per 16×16 chunk. Empty chunks carry x1 = -1; storage is reused each tick. */
export class Rects {
  readonly x0: Int16Array;
  readonly y0: Int16Array;
  readonly x1: Int16Array;
  readonly y1: Int16Array;
  readonly cx: number;
  readonly cy: number;
  chunks?: ChunkGrid;
  wakeOnOverlap = false;
  boundedWake = false;
  count = 0;
  constructor(
    readonly width = W,
    readonly height = H,
  ) {
    this.cx = Math.ceil(width / CH);
    this.cy = Math.ceil(height / CH);
    const n = this.cx * this.cy;
    this.x0 = new Int16Array(n);
    this.y0 = new Int16Array(n);
    this.x1 = new Int16Array(n);
    this.y1 = new Int16Array(n);
    this.clear();
  }
  clear() {
    this.x1.fill(-1);
    this.count = 0;
  }
  rect(x0: number, y0: number, x1: number, y1: number, wake = true) {
    x0 = Math.max(0, x0);
    y0 = Math.max(0, y0);
    x1 = Math.min(this.width - 1, x1);
    y1 = Math.min(this.height - 1, y1);
    if (x1 < x0 || y1 < y0) return;
    if (wake && this.boundedWake) {
      this.chunks?.wakeFootprint(x0, y0, x1, y1);
      wake = false;
    }
    // Most moves touch only one chunk. The fast path avoids nested loops and
    // repeated clip calculations in the hot path of cascading liquids.
    if (x0 >> 4 === x1 >> 4 && y0 >> 4 === y1 >> 4) {
      const i = (y0 >> 4) * this.cx + (x0 >> 4);
      if (wake && (this.wakeOnOverlap || this.x1[i] < 0)) this.chunks?.wakePixel(x0, y0);
      if (this.x1[i] < 0) {
        this.x0[i] = x0;
        this.y0[i] = y0;
        this.x1[i] = x1;
        this.y1[i] = y1;
        this.count++;
      } else {
        if (x0 < this.x0[i]) this.x0[i] = x0;
        if (x1 > this.x1[i]) this.x1[i] = x1;
        if (y0 < this.y0[i]) this.y0[i] = y0;
        if (y1 > this.y1[i]) this.y1[i] = y1;
      }
      return;
    }
    for (let cy = y0 >> 4; cy <= y1 >> 4; cy++)
      for (let cx = x0 >> 4; cx <= x1 >> 4; cx++) {
        const i = cy * this.cx + cx,
          left = Math.max(x0, cx * CH),
          top = Math.max(y0, cy * CH),
          right = Math.min(x1, cx * CH + 15),
          bottom = Math.min(y1, cy * CH + 15);
        if (wake && (this.wakeOnOverlap || this.x1[i] < 0)) this.chunks?.wakePixel(left, top);
        if (this.x1[i] < 0) {
          this.x0[i] = left;
          this.y0[i] = top;
          this.x1[i] = right;
          this.y1[i] = bottom;
          this.count++;
        } else {
          this.x0[i] = Math.min(this.x0[i], left);
          this.y0[i] = Math.min(this.y0[i], top);
          this.x1[i] = Math.max(this.x1[i], right);
          this.y1[i] = Math.max(this.y1[i], bottom);
        }
      }
  }
}
export class DirtyChunkManager {
  chunks!: ChunkGrid;
  curr!: Rects;
  next!: Rects;
  constructor(width = W, height = H) {
    this.resize(width, height);
  }
  resize(width: number, height: number) {
    checkDimensions(width, height);
    const curr = new Rects(width, height),
      next = new Rects(width, height);
    this.chunks = curr.chunks = next.chunks = new ChunkGrid(width, height);
    curr.boundedWake = next.boundedWake = true;
    this.curr = curr;
    this.next = next;
  }
  advance() {
    this.chunks.advance();
    const old = this.curr;
    this.curr = this.next;
    this.next = old;
    old.clear();
  }
  touch(x: number, y: number) {
    this.next.rect(x - 1, y - 1, x + 1, y + 1);
  }
  touchMove(x: number, y: number, xx: number, yy: number) {
    const x0 = Math.min(x, xx) - 1, y0 = Math.min(y, yy) - 1;
    const x1 = Math.max(x, xx) + 1, y1 = Math.max(y, yy) + 1;
    // A same-axis connected halo is a rectangle; inside a single tile its bounding box is also exact.
    if ((x === xx && y1-y0 <= 5) || (y === yy && x1-x0 <= 5) || (x0>>4 === x1>>4 && y0>>4 === y1>>4)) {
      this.next.rect(x0, y0, x1, y1);
    } else {
      this.touch(x, y); this.touch(xx, yy);
    }
  }
  paint(x: number, y: number) {
    this.curr.rect(x - 1, y - 1, x + 1, y + 1);
  }
}
