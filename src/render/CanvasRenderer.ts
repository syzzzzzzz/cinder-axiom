import { terrainStyle } from './TerrainTexture';
import { AIR, BURNING, ELECTRIC, W, H, MATERIAL_COUNT, cssColor } from '../core/materials';
import type { GridWorld } from '../core/GridWorld';
import { checkDimensions } from '../core/GridDimensions';
import { terrainAlbedo } from './TerrainAlbedo';
const palette = Array.from({ length: MATERIAL_COUNT }, (_, i) => cssColor(i));
palette.push('#a6e0fe', '#ff913f');
export class CanvasRenderer {
  private width = W;
  private height = H;
  private background?: Uint32Array;
  private css = new Map<number, string>();
  private world?: GridWorld;
  private pixels?: ImageData;
  private words?: Uint32Array;
  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    private material: Uint8Array,
    private flags: Uint8Array,
  ) {}
  private vw = W;
  private vh = H;
  resize(width: number, height: number) {
    checkDimensions(width, height);
    if (this.vw === width && this.vh === height && this.pixels) return;
    this.vw = width;
    this.vh = height;
    if (this.ctx.createImageData) {
      this.pixels = this.ctx.createImageData(width, height);
      this.words = new Uint32Array(this.pixels.data.buffer);
    }
  }
  setWorld(w: GridWorld) {
    this.material = w.mat;
    this.flags = w.flags;
    this.width = w.width;
    this.height = w.height;
    this.background = w.bgColorRGBA;
    this.world = w;
    if (!this.pixels) this.resize(this.vw, this.vh);
  }
  private visible(i: number) {
    const f = this.flags[i],
      m = this.material[i];
    if (f & ELECTRIC) return MATERIAL_COUNT;
    if (f & BURNING) return MATERIAL_COUNT + 1;
    const bg = m === AIR && this.background ? this.background[i] : 0;
    return bg ? 256 + (bg & 0x00fcfcfc) : m;
  }
  private style(v: number) {
    if (v < 256) return palette[v];
    let s = this.css.get(v);
    if (!s) {
      const c = v - 256;
      s = 'rgb(' + (c & 255) + ',' + ((c >>> 8) & 255) + ',' + ((c >>> 16) & 255) + ')';
      if (this.css.size >= 2048) this.css.clear();
      this.css.set(v, s);
    }
    return s;
  }
  draw(originX = 0, originY = 0) {
    const W = this.vw,
      H = this.vh,
      c = this.ctx;
    const ox = Math.max(0, Math.min(Math.max(0, this.width - W), Math.floor(originX))),
      oy = Math.max(0, Math.min(Math.max(0, this.height - H), Math.floor(originY)));
    c.fillStyle = palette[AIR];
    c.fillRect(0, 0, W, H);
    if (this.pixels && this.words && this.world) {
      const dest = this.words,
        w = this.world, style = terrainStyle(w);
      for (let y = 0; y < H; y++)
        for (let x = 0, j = y * W, i = (oy + y) * this.width + ox; x < W; x++, j++, i++) {
          dest[j] =
            x + ox < w.width && y + oy < w.height ? terrainAlbedo(w, i, x + ox, y + oy, style) : 0xff1b100c;
        }
      c.putImageData(this.pixels, 0, 0);
      return;
    }
    let previous = 0;
    for (let y = 0; y < Math.min(H, this.height); y++)
      for (let x = 0, limit = Math.min(W, this.width); x < limit; ) {
        const offset = (oy + y) * this.width + ox,
          m = this.visible(offset + x);
        let end = x + 1;
        while (end < limit && this.visible(offset + end) === m) end++;
        if (m) {
          if (previous !== m) {
            c.fillStyle = this.style(m);
            previous = m;
          }
          c.fillRect(x, y, end - x, 1);
        }
        x = end;
      }
  }
}
