/** Input temperatures are whole world °C; velocity uses world pixels / fixed simulation tick. */
interface ThermalGrid {
  width: number;
  temp: Int16Array;
}

interface FlowGrid {
  readonly cellSize: number;
  readonly originX: number;
  readonly originY: number;
  readonly width: number;
  readonly height: number;
  readonly solidMask: Uint8Array;
  velocityX(x: number, y: number): number;
  velocityY(x: number, y: number): number;
  pressureAt(x: number, y: number): number;
}

export const THERMAL_STOPS = [
  [-120, 175, 250, 255],
  [-20, 35, 12, 74],
  [20, 37, 88, 185],
  [150, 57, 201, 126],
  [500, 255, 210, 72],
  [850, 255, 75, 56],
  [1100, 255, 201, 150],
  [2200, 255, 249, 237],
] as const;

function rgba(r: number, g: number, b: number, a = 255) {
  return (r | (g << 8) | (b << 16) | (a << 24)) >>> 0;
}

/** Same little-endian RGBA byte layout as GridWorld.colorRGBA. One color per integer °C. */
const IR = new Uint32Array(2321);
for (let i = 0; i + 1 < THERMAL_STOPS.length; i++) {
  const lo = THERMAL_STOPS[i], hi = THERMAL_STOPS[i + 1];
  for (let t = lo[0]; t <= hi[0]; t++) {
    const f = (t - lo[0]) / (hi[0] - lo[0]);
    IR[t + 120] = rgba(
      Math.round(lo[1] + (hi[1] - lo[1]) * f),
      Math.round(lo[2] + (hi[2] - lo[2]) * f),
      Math.round(lo[3] + (hi[3] - lo[3]) * f),
    );
  }
}

const arrows = rgba(210, 252, 235, 235);
const calm = rgba(11, 25, 42, 65);
const wall = rgba(11, 25, 42, 10);

export class ScienceRaster {
  readonly bytes: Uint8ClampedArray<ArrayBuffer>;
  readonly pixels: Uint32Array<ArrayBuffer>;
  constructor(readonly width: number, readonly height: number) {
    this.bytes = new Uint8ClampedArray(width * height * 4);
    this.pixels = new Uint32Array(this.bytes.buffer);
  }

  /** View and simulation have the same top-left origin. Copies only the visible crop. */
  thermal(grid: ThermalGrid, ox: number, oy: number) {
    let dst = 0;
    for (let y = 0; y < this.height; y++) {
      let src = (oy + y) * grid.width + ox;
      for (let x = 0; x < this.width; x++, src++, dst++) {
        const t = grid.temp[src];
        this.pixels[dst] = IR[t <= -120 ? 0 : t >= 2200 ? 2320 : t + 120];
      }
    }
  }

  atmosphere(gas: { oxygenAt(x: number, y: number): number; fuelAt(x: number, y: number): number },
    flow: FlowGrid, ox: number, oy: number) {
    const pitch = 4;
    for (let wy = oy - (oy % pitch); wy < oy + this.height; wy += pitch) {
      for (let wx = ox - (ox % pitch); wx < ox + this.width; wx += pitch) {
        const o = Math.max(0, Math.min(1, gas.oxygenAt(wx, wy)));
        const f = Math.max(0, Math.min(1, gas.fuelAt(wx, wy)));
        const cx = Math.floor((wx - flow.originX) / pitch), cy = Math.floor((wy - flow.originY) / pitch);
        const solid = cx >= 0 && cy >= 0 && cx < flow.width && cy < flow.height && flow.solidMask[cx + cy * flow.width];
        const tint = solid ? rgba(29, 32, 42) :
          rgba(12 + Math.round(230*f), 14 + Math.round(130*o + 37*f), 28 + Math.round(129*o*(1-f)));
        const left = Math.max(0, wx - ox), right = Math.min(this.width, wx - ox + pitch);
        for (let y = Math.max(0, wy - oy); y < Math.min(this.height, wy - oy + pitch); y++)
          this.pixels.fill(tint, y * this.width + left, y * this.width + right);
      }
    }
  }

  /** Signed projection + impulse pressure (solver units), sampled once per 4×4 fluid cell. */
  airflow(field: FlowGrid, ox: number, oy: number) {
    this.pixels.fill(calm);
    const size = field.cellSize;
    const x0 = Math.max(0, Math.floor((ox - field.originX) / size));
    const y0 = Math.max(0, Math.floor((oy - field.originY) / size));
    const x1 = Math.min(field.width, Math.ceil((ox + this.width - field.originX) / size));
    const y1 = Math.min(field.height, Math.ceil((oy + this.height - field.originY) / size));
    for (let y = y0; y < y1; y++) {
      const wy = field.originY + y * size;
      for (let x = x0; x < x1; x++) {
        const wx = field.originX + x * size;
        const isWall = field.solidMask[y * field.width + x];
        const p = isWall ? 0 : field.pressureAt(wx + size / 2, wy + size / 2);
        const a = Math.round(185 * Math.tanh(Math.abs(p) * 0.16));
        let color = isWall ? wall : calm;
        if (a > 1) color = p > 0 ? rgba(255, 110, 71, a + 20) : rgba(70, 169, 255, a + 20);
        const left = Math.max(0, wx - ox);
        const right = Math.min(this.width, wx - ox + size);
        const bottom = Math.min(this.height, wy - oy + size);
        for (let row = Math.max(0, wy - oy); row < bottom; row++) {
          this.pixels.fill(color, row * this.width + left, row * this.width + right);
        }
      }
    }
    // World-anchored arrow lattice: a scrolling camera never moves glyphs relative to the field.
    const pitch = size * 3;
    for (let wy = Math.ceil((oy - 2) / pitch) * pitch + 2; wy < oy + this.height; wy += pitch) {
      const cy = Math.floor((wy - field.originY) / size);
      if (cy < 0 || cy >= field.height) continue;
      for (let wx = Math.ceil((ox - 2) / pitch) * pitch + 2; wx < ox + this.width; wx += pitch) {
        const cx = Math.floor((wx - field.originX) / size);
        if (cx < 0 || cx >= field.width || field.solidMask[cx + cy * field.width]) continue;
        this.arrow(wx - ox, wy - oy, field.velocityX(wx, wy), field.velocityY(wx, wy));
      }
    }
  }

  private arrow(x: number, y: number, vx: number, vy: number) {
    const v = Math.sqrt(vx * vx + vy * vy);
    if (v < 0.04) return;
    const dx = vx / v, dy = vy / v;
    const len = Math.min(10, 2 + 3.6 * Math.log1p(v));
    const tx = x + dx * len, ty = y + dy * len;
    this.line(x, y, tx, ty);
    if (len < 3) return;
    const head = 1 + len * 0.19;
    this.line(tx, ty, tx - head * (dx + 0.7 * dy), ty - head * (dy - 0.7 * dx));
    this.line(tx, ty, tx - head * (dx - 0.7 * dy), ty - head * (dy + 0.7 * dx));
  }

  private line(ax: number, ay: number, bx: number, by: number) {
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay))));
    for (let n = 0; n <= steps; n++) {
      const x = Math.round(ax + ((bx - ax) * n) / steps);
      const y = Math.round(ay + ((by - ay) * n) / steps);
      if (x >= 0 && x < this.width && y >= 0 && y < this.height) this.pixels[y * this.width + x] = arrows;
    }
  }
}
