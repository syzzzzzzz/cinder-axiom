import type { AirflowField } from './AirflowField';

/** Connected gas regions on the same wall mask as the MAC grid. Window edges are open boundaries. */
export class AtmosphereRooms {
  readonly label: Int32Array;
  readonly open: Uint8Array;
  readonly size: Uint32Array;
  private readonly queue: Int32Array;
  private readonly cached: Uint8Array;
  private ox = -1;
  private oy = -1;
  count = 0;
  constructor(private readonly wind: AirflowField) {
    const n = wind.width * wind.height;
    this.queue = new Int32Array(n);
    this.cached = new Uint8Array(n).fill(255);
    this.label = new Int32Array(n);
    this.open = new Uint8Array(n + 1);
    this.size = new Uint32Array(n + 1);
  }
  invalidate() {
    this.ox = -1;
  }
  update() {
    const g = this.wind,
      wall = g.solidMask,
      w = g.width,
      n = wall.length;
    let changed = this.ox !== g.originX || this.oy !== g.originY;
    for (let i = 0; i < n && !changed; i++) changed = wall[i] !== this.cached[i];
    if (!changed) return;
    this.ox = g.originX;
    this.oy = g.originY;
    this.cached.set(wall);
    this.label.fill(0);
    this.count = 0;
    for (let i = 0; i < n; i++) {
      if (wall[i] || this.label[i]) continue;
      const id = ++this.count;
      this.open[id] = 0;
      this.queue[0] = i;
      this.label[i] = id;
      let tail = 1;
      for (let head = 0; head < tail; head++) {
        const j = this.queue[head],
          x = j % w;
        if (!x || x === w - 1 || j < w || j >= n - w) this.open[id] = 1;
        for (let k = 0; k < 4; k++) {
          const a = k === 0 ? (x ? j - 1 : -1) : k === 1 ? (x < w - 1 ? j + 1 : -1) : k === 2 ? j - w : j + w;
          if (a < 0 || a >= n || wall[a] || this.label[a]) continue;
          this.queue[tail++] = a;
          this.label[a] = id;
        }
      }
      this.size[id] = tail;
    }
  }
}
