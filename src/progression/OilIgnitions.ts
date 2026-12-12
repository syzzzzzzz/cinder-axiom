/** Count only ignitions in an active chemistry timeline. Reuse the ring across resets. */
export class OilIgnitions {
  private tick?: number;
  private head = 0;
  private size = 0;
  private readonly times = new Int32Array(80);

  reset() {
    this.tick = undefined;
    this.head = this.size = 0;
  }
  begin(tick: number) { this.tick = tick; }
  record() {
    if (this.tick === undefined) return false;
    this.times[this.head] = this.tick;
    this.head = (this.head + 1) % this.times.length;
    this.size = Math.min(this.times.length, this.size + 1);
    return this.size === this.times.length && this.tick - this.times[this.head] < 120;
  }
}
