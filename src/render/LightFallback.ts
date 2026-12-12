import { LightField, LightingOptions } from './LightField';

const TILE = 18;
const MAX_LIGHTS = 14;
export class LightFallback {
  private score = new Float32Array(0);
  private source = new Int32Array(0);
  private readonly sourceScore = new Uint8Array(MAX_LIGHTS);
  private readonly selected = new Int32Array(MAX_LIGHTS);
  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    private readonly field: LightField,
  ) {}
  private sources() {
    const W = this.field.width,
      H = this.field.height,
      COLS = Math.ceil(W / TILE),
      COUNT = COLS * Math.ceil(H / TILE);
    if (this.score.length !== COUNT) {
      this.score = new Float32Array(COUNT);
      this.source = new Int32Array(COUNT);
    }
    const meta = this.field.meta;
    this.score.fill(0);
    this.selected.fill(-1);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const p = (y * W + x) * 4,
          r = meta[p],
          g = meta[p + 1],
          b = meta[p + 2],
          m = Math.max(r, g, b);
        if (m < 70) continue;
        const i = Math.floor(y / TILE) * COLS + Math.floor(x / TILE),
          dx = (x % TILE) - TILE / 2,
          dy = (y % TILE) - TILE / 2;
        const s = m + 9 - (dx * dx + dy * dy) * 0.13;
        if (s > this.score[i]) {
          this.source[i] = p;
          this.score[i] = s;
        }
      }
    let n = 0;
    while (n < MAX_LIGHTS) {
      let best = -1,
        v = 0;
      for (let i = 0; i < COUNT; i++)
        if (this.score[i] > v) {
          v = this.score[i];
          best = i;
        }
      if (best < 0) break;
      const p = this.source[best],
        x = (p / 4) % W,
        y = Math.floor(p / (4 * W));
      this.score[best] = 0;
      let near = false;
      for (let k = 0; k < n; k++) {
        const q = this.selected[k],
          dx = ((q / 4) % W) - x,
          dy = Math.floor(q / (4 * W)) - y;
        if (dx * dx + dy * dy < 22 * 22) {
          near = true;
          break;
        }
      }
      for (let k = 0; k < this.field.pointCount; k++) {
        const q = k * 4,
          dx = this.field.pointPositions[q] - x,
          dy = this.field.pointPositions[q + 1] - y;
        if (dx * dx + dy * dy < 100) {
          near = true;
          break;
        }
      }
      if (!near) {
        this.selected[n] = p;
        this.sourceScore[n] = Math.max(meta[p], meta[p + 1], meta[p + 2]);
        n++;
      }
    }
    return n;
  }
  private shape(x: number, y: number, r: number, segments: number) {
    const W = this.field.width,
      H = this.field.height;
    const c = this.ctx,
      m = this.field.meta;
    c.beginPath();
    for (let a = 0; a < segments; a++) {
      const t = (a * 2 * Math.PI) / segments,
        dx = Math.cos(t),
        dy = Math.sin(t);
      let transparency = 1,
        len = r;
      for (let d = 2; d <= r; d += 1.4) {
        const sx = Math.floor(x + dx * d),
          sy = Math.floor(y + dy * d);
        if (sx < 0 || sx >= W || sy < 0 || sy >= H) {
          len = d;
          break;
        }
        const at = (sy * W + sx) * 4,
          opacity = m[at + 3];
        if (opacity > 242) {
          len = d;
          break;
        }
        transparency *= 1 - opacity * 0.0015;
        if (transparency < 0.53) {
          len = d;
          break;
        }
      }
      const px = x + dx * len,
        py = y + dy * len;
      if (a === 0) c.moveTo(px, py);
      else c.lineTo(px, py);
    }
    c.closePath();
  }
  draw(o: LightingOptions, motion = false) {
    const W = this.field.width,
      H = this.field.height;
    const c = this.ctx,
      m = this.field.meta;
    c.clearRect(0, 0, W, H);
    if (o.mode === 2) return;
    const darkness =
      o.ambient <= 0.065 ? 1 - o.ambient * 1.9 : Math.max(0.07, Math.min(0.46, 0.55 - o.ambient * 0.88));
    c.fillStyle =
      o.mode === 1
        ? 'rgb(' +
          Math.round(o.ambient * 127) +
          ',' +
          Math.round(o.ambient * 143) +
          ',' +
          Math.round(o.ambient * 187) +
          ')'
        : 'rgba(3,6,17,' + darkness + ')';
    c.fillRect(0, 0, W, H);
    if (this.field.ambientScale < 1) {
      const [x,y,r,b] = this.field.ambientZone;
      c.fillStyle = 'rgba(3,6,17,' + (1-this.field.ambientScale)*0.65 + ')';
      c.fillRect(x,y,r-x,b-y);
    }
    const n = this.sources(),
      segments = motion ? 36 : o.rays * 3;
    for (let i = -this.field.pointCount; i < n; i++) {
      const idx = -i - 1,
        j = idx * 4,
        k = this.selected[i],
        direct = i < 0,
        pos = this.field.pointPositions,
        col = this.field.pointColors;
      const x = direct ? pos[j] : ((k / 4) % W) + 0.5,
        y = direct ? pos[j + 1] : Math.floor(k / (4 * W)) + 0.5,
        str = direct ? Math.max(col[j], col[j + 1], col[j + 2]) : this.sourceScore[i] / 255;
      const r = direct ? pos[j + 2] : 15 + str * 34;
      const r8 = direct ? Math.round(col[j] * 255) : Math.max(25, m[k]),
        g8 = direct ? Math.round(col[j + 1] * 255) : Math.max(20, m[k + 1]),
        b8 = direct ? Math.round(col[j + 2] * 255) : Math.max(22, m[k + 2]);
      this.shape(x, y, r, segments);
      if (o.mode === 0) {
        c.globalCompositeOperation = 'destination-out';
        const reveal = c.createRadialGradient(x, y, 0, x, y, r);
        reveal.addColorStop(0, 'rgba(255,255,255,' + Math.min(0.96, str * 0.93) + ')');
        reveal.addColorStop(0.42, 'rgba(255,255,255,' + str * 0.44 + ')');
        reveal.addColorStop(1, 'rgba(255,255,255,0)');
        c.fillStyle = reveal;
        c.fill();
      }
      c.globalCompositeOperation = o.mode === 1 ? 'lighter' : 'source-over';
      const tint = c.createRadialGradient(x, y, 0, x, y, r);
      const color = 'rgba(' + r8 + ',' + g8 + ',' + b8 + ',';
      tint.addColorStop(0, color + (o.mode === 1 ? 0.95 : str * 0.29) + ')');
      tint.addColorStop(0.37, color + (o.mode === 1 ? 0.52 : str * 0.12) + ')');
      tint.addColorStop(1, color + '0)');
      c.fillStyle = tint;
      c.fill();
    }
    c.globalCompositeOperation = 'source-over';
  }
}
