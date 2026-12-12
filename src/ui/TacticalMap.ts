import { W, H, WATER, OIL, ACID, LAVA } from '../core/materials';
type Rect = { x: number; y: number; width: number; height: number };
type Point = { x: number; y: number };
export interface MapLayout {
  rooms: readonly Rect[];
  pools: readonly (Rect & { material: number })[];
  weakPoints: readonly Rect[];
  exit: Point;
  chests?: readonly Point[];
}
const TILE = 32,
  colors: Record<number, string> = {
    [WATER]: '#4ba9eeaa',
    [OIL]: '#ae7e4daa',
    [ACID]: '#8fdf4eaa',
    [LAVA]: '#ff782fbb',
  };
/** Exploration persists per floor. Markers and geometry are clipped to discovered tiles. */
export class TacticalMap {
  private layout?: MapLayout;
  private w = 1;
  private h = 1;
  private cols = 1;
  private rows = 1;
  private fog = new Uint8Array(1);
  private base?: HTMLCanvasElement;
  private dirty = true;
  private readonly ctx: CanvasRenderingContext2D | null;
  constructor(private readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d');
  }
  release() {
    this.layout = undefined;
    this.base = undefined;
    this.fog = new Uint8Array(0);
    this.dirty = true;
  }
  reset(layout: MapLayout, w: number, h: number) {
    this.layout = layout;
    this.w = w;
    this.h = h;
    this.cols = Math.ceil(w / TILE);
    this.rows = Math.ceil(h / TILE);
    this.fog = new Uint8Array(this.cols * this.rows);
    this.dirty = true;
  }
  isExplored(x: number, y: number) {
    return (
      x >= 0 &&
      y >= 0 &&
      x < this.w &&
      y < this.h &&
      !!this.fog[((y / TILE) | 0) * this.cols + ((x / TILE) | 0)]
    );
  }
  draw(cam: Point & { width?: number; height?: number }, px: number, py: number) {
    const dst = this.ctx,
      l = this.layout;
    if (!dst || !l) return;
    for (
      let y = Math.max(0, Math.floor(cam.y / TILE));
      y < Math.min(this.rows, Math.ceil((cam.y + (cam.height ?? H)) / TILE));
      y++
    )
      for (
        let x = Math.max(0, Math.floor(cam.x / TILE));
        x < Math.min(this.cols, Math.ceil((cam.x + (cam.width ?? W)) / TILE));
        x++
      ) {
        const i = y * this.cols + x;
        if (!this.fog[i]) {
          this.fog[i] = 1;
          this.dirty = true;
        }
      }
    const cw = this.canvas.width,
      ch = this.canvas.height,
      sx = cw / this.w,
      sy = ch / this.h;
    const base = (this.base ??= this.canvas.ownerDocument.createElement('canvas'));
    if (base.width !== cw || base.height !== ch) {
      base.width = cw;
      base.height = ch;
      this.dirty = true;
    }
    if (this.dirty) {
      const c = base.getContext('2d');
      if (!c) return;
      c.fillStyle = '#0b0b17';
      c.fillRect(0, 0, cw, ch);
      c.save();
      c.beginPath();
      for (let y = 0; y < this.rows; y++)
        for (let x = 0; x < this.cols; ) {
          if (!this.fog[y * this.cols + x]) {
            x++;
            continue;
          }
          let end = x + 1;
          while (end < this.cols && this.fog[y * this.cols + end]) end++;
          c.rect(x * TILE * sx, y * TILE * sy, (end - x) * TILE * sx, TILE * sy);
          x = end;
        }
      c.clip();
      c.fillStyle = '#252631';
      c.fillRect(0, 0, cw, ch);
      c.strokeStyle = '#827988';
      c.lineWidth = 1;
      for (const r of l.rooms) {
        c.fillStyle = '#33313d';
        c.fillRect(r.x * sx, r.y * sy, r.width * sx, r.height * sy);
        c.strokeRect(r.x * sx, r.y * sy, r.width * sx, r.height * sy);
      }
      for (const p of l.pools) {
        c.fillStyle = colors[p.material] ?? '#bbb8';
        c.fillRect(p.x * sx, p.y * sy, p.width * sx, Math.max(1, p.height * sy));
      }
      c.strokeStyle = '#ffc761';
      c.setLineDash([2, 1]);
      c.beginPath();
      for (const r of l.weakPoints) {
        c.moveTo(r.x * sx, r.y * sy);
        c.lineTo((r.x + r.width) * sx, r.y * sy);
      }
      c.stroke();
      c.setLineDash([]);
      for (const p of l.chests ?? []) {
        if (this.isExplored(p.x, p.y)) {
          c.fillStyle = '#edd38a';
          c.fillRect(p.x * sx - 1, p.y * sy - 1, 3, 2);
        }
      }
      if (this.isExplored(l.exit.x, l.exit.y)) {
        c.fillStyle = '#a4ffcc';
        c.fillRect(l.exit.x * sx - 1, l.exit.y * sy - 2, 3, 4);
      }
      c.restore();
      this.dirty = false;
    }
    dst.drawImage(base, 0, 0);
    dst.fillStyle = '#fff';
    dst.fillRect(Math.round(px * sx) - 1, Math.round(py * sy) - 1, 3, 3);
  }
}
