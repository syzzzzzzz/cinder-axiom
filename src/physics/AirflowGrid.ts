import { PressureStencil } from './PressureStencil';
import { type GridWorld } from '../core/GridWorld';
import { type DirtyChunkManager, type Rects } from '../core/DirtyChunkManager';
import { AIR, SOLID, SPARK, phase } from '../core/materials';

/** 4 world pixels per staggered velocity cell. All long-lived arrays are allocated on world resize. */
export class AirflowGrid {
  readonly stencil: PressureStencil;
  maskRevision = 0;
  private maskChanged = true;
  readonly cellSize = 4;
  readonly width: number;
  readonly height: number;
  originX = 0;
  originY = 0;
  readonly vx: Float32Array;
  readonly vy: Float32Array;
  readonly vxNext: Float32Array;
  readonly vyNext: Float32Array;
  readonly pressure: Float32Array;
  readonly pressureNext: Float32Array;
  readonly divergence: Float32Array;
  readonly inverseNeighbors: Float32Array;
  readonly curl: Float32Array;
  readonly pulse: Float32Array;
  readonly heat: Float32Array;
  readonly solidMask: Uint8Array;
  protected invalid = true;
  protected readonly world: GridWorld;
  private readonly dirty?: DirtyChunkManager;

  constructor(world: GridWorld, dirty?: DirtyChunkManager) {
    this.world = world;
    this.dirty = dirty;
    this.width = Math.ceil(Math.min(world.width, 560) / 4);
    this.height = Math.ceil(Math.min(world.height, 376) / 4);
    const n = this.width * this.height;
    this.stencil = new PressureStencil(this.width, this.height);
    this.stencil.enabled = false;
    this.vx = new Float32Array(n);
    this.vy = new Float32Array(n);
    this.vxNext = new Float32Array(n);
    this.vyNext = new Float32Array(n);
    this.pressure = new Float32Array(n);
    this.pressureNext = new Float32Array(n);
    this.divergence = new Float32Array(n);
    this.inverseNeighbors = new Float32Array(n);
    this.curl = new Float32Array(n);
    this.pulse = new Float32Array(n);
    this.heat = new Float32Array(n);
    this.solidMask = new Uint8Array(n);
  }
  protected worldIndex(x: number, y: number) {
    const cx = (Math.floor(x) - this.originX) >> 2;
    const cy = (Math.floor(y) - this.originY) >> 2;
    return cx >= 0 && cx < this.width && cy >= 0 && cy < this.height ? cx + cy * this.width : -1;
  }
  private shift(lane: Float32Array, dx: number, dy: number) {
    const w = this.width,
      h = this.height;
    if (Math.abs(dx) >= w || Math.abs(dy) >= h) {
      lane.fill(0);
      return;
    }
    const lo = Math.max(0, -dx),
      hi = Math.min(w, w - dx);
    for (let k = 0; k < h; k++) {
      const y = dy < 0 ? h - 1 - k : k,
        src = y + dy,
        row = y * w;
      if (src < 0 || src >= h) lane.fill(0, row, row + w);
      else {
        lane.copyWithin(row + lo, src * w + lo + dx, src * w + hi + dx);
        if (lo) lane.fill(0, row, row + lo);
        if (hi < w) lane.fill(0, row + hi, row + w);
      }
    }
  }
  private origin(lo: number, hi: number, old: number, n: number, extent: number) {
    if (lo >= old && hi < old + n * 4) return old;
    const centered = hi - lo >= n * 4 ? lo : (lo + hi + 1 - n * 4) / 2;
    return 4 * Math.max(0, Math.min(Math.ceil(extent / 4) - n, Math.floor(centered / 4)));
  }
  protected prepare(left: number, top: number, right: number, bottom: number, thermal?: Rects, input?: Rects) {
    const ox = this.origin(left, right, this.originX, this.width, this.world.width);
    const oy = this.origin(top, bottom, this.originY, this.height, this.world.height);
    if (ox !== this.originX || oy !== this.originY) {
      const dx = (ox - this.originX) >> 2,
        dy = (oy - this.originY) >> 2;
      this.shift(this.vx, dx, dy);
      this.shift(this.vy, dx, dy);
      this.shift(this.pulse, dx, dy);
      this.pressure.fill(0);
      this.pressureNext.fill(0);
      this.vxNext.fill(0);
      this.vyNext.fill(0);
      this.curl.fill(0);
      this.divergence.fill(0);
      this.originX = ox;
      this.originY = oy;
      this.invalid = true;
    }
    if (this.invalid || !this.dirty) {
      this.world.chunks?.wakeRect(ox, oy, ox + this.width * 4 - 1, oy + this.height * 4 - 1);
      for (let y = 0; y < this.height; y++) for (let x = 0; x < this.width; x++) this.refresh(x, y);
      this.invalid = false;
    } else {
      this.refreshDirty(input ?? this.dirty.curr, this.dirty.next, thermal);
    }
    if (this.maskChanged) this.maskRevision++;
    this.maskChanged = false;
  }
  private refreshDirty(current: Rects, upcoming: Rects, thermal?: Rects) {
    if (!current.count && !upcoming.count && !thermal?.count) return;
    const ox = this.originX,
      oy = this.originY,
      w = this.width,
      h = this.height;
    const endY = Math.min(current.cy - 1, (oy + h * 4 - 1) >> 4);
    const endX = Math.min(current.cx - 1, (ox + w * 4 - 1) >> 4);
    for (let cy = oy >> 4; cy <= endY; cy++) {
      for (let cx = ox >> 4; cx <= endX; cx++) {
        const j = cy * current.cx + cx;
        // One union per 16px world chunk, even when CA and heat touched the same cells.
        let x0 = 32767,
          y0 = 32767,
          x1 = -1,
          y1 = -1;
        if (current.x1[j] >= 0) {
          x0 = current.x0[j];
          x1 = current.x1[j];
          y0 = current.y0[j];
          y1 = current.y1[j];
        }
        if (upcoming.x1[j] >= 0) {
          x0 = Math.min(x0, upcoming.x0[j]);
          x1 = Math.max(x1, upcoming.x1[j]);
          y0 = Math.min(y0, upcoming.y0[j]);
          y1 = Math.max(y1, upcoming.y1[j]);
        }
        if (thermal && thermal.x1[j] >= 0) {
          x0 = Math.min(x0, thermal.x0[j]);
          x1 = Math.max(x1, thermal.x1[j]);
          y0 = Math.min(y0, thermal.y0[j]);
          y1 = Math.max(y1, thermal.y1[j]);
        }
        if (x1 < 0) continue;
        x0 = Math.max(0, (x0 - ox) >> 2);
        x1 = Math.min(w - 1, (x1 - ox) >> 2);
        y0 = Math.max(0, (y0 - oy) >> 2);
        y1 = Math.min(h - 1, (y1 - oy) >> 2);
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.refresh(x, y);
      }
    }
  }
  private refresh(cx: number, cy: number) {
    const w = this.world.width,
      h = this.world.height,
      mat = this.world.mat,
      temp = this.world.temp;
    const px = this.originX + cx * 4,
      py = this.originY + cy * 4;
    const endX = Math.min(px + 4, w),
      endY = Math.min(py + 4, h);
    let blocks = 0,
      hot = 0;
    for (let y = py; y < endY; y++) {
      const stop = y * w + endX;
      for (let i = y * w + px; i < stop; i++) {
        const m = mat[i];
        if (m !== AIR && m !== SPARK && phase[m] === SOLID) blocks++;
        if (temp[i] > 120) hot += Math.min(1200, temp[i] - 120);
      }
    }
    const i = cx + cy * this.width;
    // Four occupied pixels also catch a one-pixel-thick wall across this 4x4 cell.
    const solid = Number(blocks >= Math.min(endX - px, endY - py));
    this.heat[i] = hot / 96000;
    if (solid !== this.solidMask[i]) this.maskChanged = true;
    this.solidMask[i] = solid;
    if (this.solidMask[i]) {
      // Close all four MAC faces immediately, including the two owned by adjacent sleeping cells.
      if (cx) this.vx[i-1] = this.vxNext[i-1] = 0;
      if (cy) this.vy[i-this.width] = this.vyNext[i-this.width] = 0;
      this.vxNext[i] = this.vyNext[i] = this.curl[i] = 0;
      this.vx[i] = this.vy[i] = this.pressure[i] = this.pressureNext[i] = this.pulse[i] = 0;
    }
  }
}
