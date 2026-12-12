// Macro-cell residency is separate from the exact 16px CA dirty rectangles.
export class ChunkGrid {
  readonly cols: number;
  readonly rows: number;
  readonly dirty: Uint8Array;
  readonly awakeTimer: Uint16Array;
  private active: number;
  private on = true;
  get enabled() { return this.on; }
  set enabled(value: boolean) {
    if (this.on !== value) {
      this.awakeTimer.fill(this.delay);
      this.dirty.fill(0);
      this.active = this.dirty.length;
      this.on = value;
    }
  }
  constructor(readonly width: number, readonly height: number, public delay = 90) {
    this.cols = Math.ceil(width / 64);
    this.rows = Math.ceil(height / 64);
    this.active = this.cols * this.rows;
    this.dirty = new Uint8Array(this.active);
    this.awakeTimer = new Uint16Array(this.active).fill(delay);
  }
  setSleepDelay(ticks:number) {
    if(ticks===this.delay || !Number.isFinite(ticks))return;
    this.delay=Math.max(1,Math.min(65535,Math.trunc(ticks)));
    for(let i=0;i<this.awakeTimer.length;i++)this.awakeTimer[i]=Math.min(this.awakeTimer[i],this.delay);
  }
  get activeChunks() { return this.enabled ? this.active : this.dirty.length; }
  get sleepingChunkRatio() { return 1 - this.activeChunks / this.dirty.length; }
  isAwake(x: number, y: number) {
    return !this.enabled || this.awakeTimer[(y >> 6) * this.cols + (x >> 6)] !== 0;
  }
  wakePixel(x: number, y: number) {
    if (!this.enabled || x < 0 || x >= this.width || y < 0 || y >= this.height) return;
    this.wake(x >> 6, y >> 6);
  }
  /** The caller already included its physical dependency halo in these bounds. */
  wakeFootprint(x0: number, y0: number, x1: number, y1: number) {
    if (!this.enabled) return;
    const right = Math.min(this.cols - 1, x1 >> 6), bottom = Math.min(this.rows - 1, y1 >> 6);
    for (let y = Math.max(0, y0 >> 6); y <= bottom; y++) for (let x = Math.max(0, x0 >> 6); x <= right; x++) {
      const k = y*this.cols+x;
      if (!this.awakeTimer[k]) this.active++;
      this.awakeTimer[k] = this.delay;
    }
  }
  wakeRect(x0: number, y0: number, x1: number, y1: number) {
    if (!this.enabled) return;
    const right = Math.min(this.cols - 1, x1 >> 6), bottom = Math.min(this.rows - 1, y1 >> 6);
    for (let y = Math.max(0, y0 >> 6); y <= bottom; y++)
      for (let x = Math.max(0, x0 >> 6); x <= right; x++) this.wake(x, y);
  }
  private wake(x: number, y: number) {
    const k = y * this.cols + x;
    if (this.dirty[k]) return;
    this.dirty[k] = 1;
    for (let j = Math.max(0, y - 1); j <= Math.min(this.rows - 1, y + 1); j++)
      for (let i = Math.max(0, x - 1); i <= Math.min(this.cols - 1, x + 1); i++) {
        const n = j * this.cols + i;
        if (!this.awakeTimer[n]) this.active++;
        this.awakeTimer[n] = this.delay;
      }
  }
  advance() {
    if (!this.enabled) return;
    for (let i = 0; i < this.awakeTimer.length; i++)
      if (this.awakeTimer[i] && !--this.awakeTimer[i]) this.active--;
    this.dirty.fill(0);
  }
}
