import { Rects } from './DirtyChunkManager';

function merge(source: Rects, dest: Rects) {
  if (!source.count) return;
  for (let i = 0; i < source.x1.length; i++)
    if (source.x1[i] >= 0) dest.rect(source.x0[i], source.y0[i], source.x1[i], source.y1[i]);
}

/** Preserve exactly the dirty coverage skipped by a 30 Hz field tick, independently of 60 Hz CA. */
export class FieldCadence {
  stride: 1 | 2 = 1;
  readonly pending: Rects;
  constructor(width: number, height: number) { this.pending = new Rects(width, height); }
  input(source: Rects, tick: number) {
    if (this.stride === 2 && (tick & 1)) {
      merge(source, this.pending);
      return null;
    }
    if (!this.pending.count) return source;
    merge(source, this.pending);
    return this.pending;
  }
}
