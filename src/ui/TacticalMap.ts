import { W, H, WATER, OIL, ACID, LAVA, AIR, SPARK, POWDER, SOLID, phase } from '../core/materials';
type Rect = { x: number; y: number; width: number; height: number };
type Point = { x: number; y: number };
export interface MapLayout {
  rooms: readonly Rect[];
  pools: readonly (Rect & { material: number })[];
  weakPoints: readonly Rect[];
  exit: Point;
  escapeTrail?:{portal:Rect};
  chests?: readonly Point[];
  grammar?: {secretRoom?: Rect};
  vault?: { target: Point };
  /** A rest/chamber can expose its own supply marker, independent of the next-floor exit. */
  shop?: Point;
}
type MapRaster = { readonly mat: Uint8Array };
const fogTint = [12, 17, 29], solidTint = [39, 47, 64], spaceTint = [160, 183, 190],
  exitTint = '#a4ffcc', vaultTint = '#ffb873';
const TILE = 32,
  colors: Record<number, string> = {
    [WATER]: '#4ba9eeaa',
    [OIL]: '#ae7e4daa',
    [ACID]: '#8fdf4eaa',
    [LAVA]: '#ff782fbb',
  };
/** Geometry is fog-clipped. Unknown objectives show a bearing, never an exact map coordinate. */
export class TacticalMap {
  private layout?: MapLayout;
  private w = 1;
  private h = 1;
  private cols = 1;
  private rows = 1;
  private fog = new Uint8Array(1);
  private base?: HTMLCanvasElement;
  private dirty = true;
  private raster?: MapRaster;
  private image?: ImageData;
  private frames = 0;
  private secretDiscovered = false;
  private readonly ctx: CanvasRenderingContext2D | null;
  constructor(private readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d');
  }
  release() {
    this.layout = undefined;
    this.base = undefined;
    this.fog = new Uint8Array(0);
    this.raster = this.image = undefined;
    this.dirty = true;
  }
  reset(layout: MapLayout, w: number, h: number, raster?: MapRaster) {
    this.layout = layout;
    this.w = w;
    this.h = h;
    this.raster = raster;
    this.image = undefined;
    this.frames = 0;
    this.secretDiscovered = false;
    this.cols = Math.ceil(w / TILE);
    this.rows = Math.ceil(h / TILE);
    this.fog = new Uint8Array(this.cols * this.rows);
    this.dirty = true;
  }
  private hidden(x:number,y:number){
    const r=this.layout?.grammar?.secretRoom;
    return !!r&&!this.secretDiscovered&&x>=r.x&&x<r.x+r.width&&y>=r.y&&y<r.y+r.height;
  }
  isExplored(x: number, y: number) {
    return (
      !this.hidden(x,y) && x >= 0 &&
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
    if(this.hidden(px,py)){
      this.secretDiscovered=true;
      this.dirty=true;
    }
    if (this.raster && (++this.frames % 6) === 0) this.dirty = true;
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
      this.image = undefined;
      this.dirty = true;
    }
    if (this.dirty) {
      const c = base.getContext('2d');
      if (!c) return;
      if (this.raster) this.paintRaster(c, cw, ch);
      else {
        c.fillStyle = '#0c111d';
        c.fillRect(0, 0, cw, ch);
      }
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
      if (!this.raster) {
        // Handcrafted layouts without raster data retain their outlines.
        c.fillStyle = '#272f40';
        c.fillRect(0, 0, cw, ch);
        c.strokeStyle = '#a0b7be';
        c.lineWidth = 1;
        for (const r of l.rooms) {
          c.fillStyle = '#657786';
          c.fillRect(r.x * sx, r.y * sy, r.width * sx, r.height * sy);
          c.strokeRect(r.x * sx, r.y * sy, r.width * sx, r.height * sy);
        }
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
      c.restore();
      this.dirty = false;
    }
    dst.drawImage(base, 0, 0);
    this.goal(dst, l.exit, exitTint, px, py, cw, ch, 0, true);
    const alt=l.escapeTrail?.portal;
    if(alt&&this.isExplored(alt.x+alt.width/2,alt.y+alt.height/2))
      this.goal(dst,{x:alt.x+alt.width/2,y:alt.y+alt.height/2},'#9af6be',px,py,cw,ch,0,false);
    if (l.shop) this.goal(dst, l.shop, '#e6d690', px, py, cw, ch, 3, true);
    if (l.vault) this.goal(dst, l.vault.target, vaultTint, px, py, cw, ch, 7, true);
    const x = Math.min(cw - 3, Math.max(2, Math.round(px * sx)));
    const y = Math.min(ch - 3, Math.max(2, Math.round(py * sy)));
    dst.fillStyle = '#171925';
    dst.fillRect(x - 2, y - 2, 5, 5);
    dst.fillStyle = '#fff';
    dst.fillRect(x - 1, y - 1, 3, 3);
  }

  /** Sample the real raster, not rectangular room metadata that misses angled shafts and narrow corridors. */
  private paintRaster(c: CanvasRenderingContext2D, cw: number, ch: number) {
    const image = (this.image ??= c.createImageData(cw, ch));
    const data = image.data, mat = this.raster!.mat, dx = this.w / cw, dy = this.h / ch;
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      const j = 4 * (y * cw + x), wx = (x + .5) * dx, wy = (y + .5) * dy;
      let solid = 0;
      const explored = this.isExplored(wx, wy);
      if (explored) {
        for (let yy = 0; yy < 3; yy++) for (let xx = 0; xx < 3; xx++) {
          const m = mat[Math.floor((y + (yy + .5) / 3) * dy) * this.w +
            Math.floor((x + (xx + .5) / 3) * dx)];
          solid += Number(m !== AIR && m !== SPARK && (phase[m] === SOLID || phase[m] === POWDER));
        }
      }
      // Favor substantial open samples so a narrow shaft remains readable at 10:1 miniature scale.
      const mix = solid * (solid + 3) / 108;
      for (let k = 0; k < 3; k++) data[j + k] = explored
        ? spaceTint[k] + mix * (solidTint[k] - spaceTint[k]) : fogTint[k];
      data[j + 3] = 255;
    }
    c.putImageData(image, 0, 0);
  }

  private goal(
    dst: CanvasRenderingContext2D, point: Point, tint: string, px: number, py: number,
    cw: number, ch: number, inset: number, bearing: boolean,
  ) {
    if (this.isExplored(point.x, point.y)) {
      const x = Math.min(cw - 4, Math.max(3, Math.round(point.x * cw / this.w)));
      const y = Math.min(ch - 4, Math.max(3, Math.round(point.y * ch / this.h)));
      dst.fillStyle = '#171925';
      dst.fillRect(x - 3, y - 3, 7, 7);
      dst.fillStyle = tint;
      dst.fillRect(x - 1, y - 2, 3, 5);
      dst.fillRect(x - 2, y - 1, 5, 3);
      return;
    }
    if (!bearing || !this.raster) return;
    const angle = Math.round(Math.atan2((point.y - py) * ch / this.h, (point.x - px) * cw / this.w)
      * 4 / Math.PI) * Math.PI / 4;
    const u = Math.cos(angle), v = Math.sin(angle);
    const border = Math.min(6 + inset, cw / 2 - 1, ch / 2 - 1);
    const t = Math.min((cw / 2 - border) / Math.abs(u), (ch / 2 - border) / Math.abs(v));
    const x = cw / 2 + u * t, y = ch / 2 + v * t;
    dst.beginPath();
    dst.moveTo(x - 3 * u - 3 * v, y - 3 * v + 3 * u);
    dst.lineTo(x + 3 * u, y + 3 * v);
    dst.lineTo(x - 3 * u + 3 * v, y - 3 * v - 3 * u);
    dst.strokeStyle = '#141921';
    dst.lineWidth = 4;
    dst.stroke();
    dst.strokeStyle = tint;
    dst.lineWidth = 2;
    dst.stroke();
  }
}
