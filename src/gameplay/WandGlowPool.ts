// Stable-order compact prefix. No new records, iterators or survivor arrays in the tick path.
export class WandGlowPool {
  private readonly data = new Int32Array(4096 * 6);
  count = 0;

  add(x: number, y: number, r: number, g: number, b: number, life: number) {
    if (this.count === 4096) return;
    const i = this.count++ * 6, d = this.data;
    d[i] = x; d[i+1] = y; d[i+2] = r; d[i+3] = g; d[i+4] = b; d[i+5] = life;
  }

  tick() {
    const d = this.data;
    let w = 0;
    for (let r = 0; r < this.count * 6; r += 6) {
      if (--d[r+5] <= 0) continue;
      if (w !== r) for (let k = 0; k < 6; k++) d[w+k] = d[r+k];
      w += 6;
    }
    this.count = w / 6;
  }

  emit(fn: (x: number, y: number, r: number, g: number, b: number, life: number) => void) {
    const d = this.data;
    for (let i = 0; i < this.count * 6; i += 6) fn(d[i], d[i+1], d[i+2], d[i+3], d[i+4], d[i+5]);
  }
}
