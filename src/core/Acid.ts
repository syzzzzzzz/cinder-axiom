import { FOUNDATION } from './TerrainHardness';
import { properties } from './materials';
import { GridWorld } from './GridWorld';
import { DirtyChunkManager } from './DirtyChunkManager';

// Per-pixel flag, transported by GridWorld.swap. Never applied to unaffected scenery.
export const DETACHED = 8;
const MAX_CHIP = 96;
export const resistsAcid = (m: number) => properties[m].acidResistance >= 1;
const structural = (m: number) => properties[m].loadBearing;

export class AcidFragments {
  private readonly mark: Uint32Array;
  private readonly queue = new Int32Array(MAX_CHIP + 1);
  private stamp = 0;
  private tail = 0;
  constructor(
    private w: GridWorld,
    private dirty: DirtyChunkManager,
  ) {
    this.mark = new Uint32Array(w.size);
  }
  private push(i: number) {
    if (
      this.tail > MAX_CHIP ||
      this.mark[i] === this.stamp ||
      !structural(this.w.mat[i]) ||
      this.w.flags[i] & DETACHED
    )
      return;
    this.mark[i] = this.stamp;
    this.queue[this.tail++] = i;
  }
  private check(i: number) {
    const { width: W, height: H } = this.w;
    if (!structural(this.w.mat[i]) || this.w.flags[i] & DETACHED) return;
    this.stamp = (this.stamp + 1) >>> 0;
    if (!this.stamp) {
      this.mark.fill(0);
      this.stamp = 1;
    }
    this.tail = 0;
    this.push(i);
    for (let h = 0; h < this.tail; h++) {
      const k = this.queue[h],
        x = k % W,
        y = (k / W) | 0;
      if (y === H - 1 || (this.w.flags[k] & FOUNDATION)) return;
      if (x > 0) this.push(k - 1);
      if (x + 1 < W) this.push(k + 1);
      if (y > 0) this.push(k - W);
      this.push(k + W);
      if (this.tail > MAX_CHIP) return; // a wall/terrain body, not a small separated chip
    }
    for (let n = 0; n < this.tail; n++) {
      const k = this.queue[n];
      this.w.flags[k] |= DETACHED;
      this.dirty.touch(k % W, (k / W) | 0);
    }
  }
  afterDissolve(i: number) {
    // The game scene owns the 12B warning/extraction pipeline. Legacy isolated puzzle
    // worlds fall back to loose pixels; never simulate the same island as powder and a rigid.
    if (this.w.onStructureCut) return;
    const { width: W, height: H } = this.w;
    const x = i % W,
      y = (i / W) | 0;
    if (x > 0) this.check(i - 1);
    if (x < W - 1) this.check(i + 1);
    if (y > 0) this.check(i - W);
    if (y < H - 1) this.check(i + W);
  }
}
