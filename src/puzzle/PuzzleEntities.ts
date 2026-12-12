import * as M from '../core/materials';
import type { SimulationEngine } from '../core/SimulationEngine';
import type { LightField } from '../render/LightField';
import type { PuzzleSetup, SensorZone } from './PuzzleTypes';

const radius = 4;
const inZone = (s: SensorZone, x: number, y: number) =>
  x >= s.x && y >= s.y && x < s.x + s.w && y < s.y + s.h;
interface Ball {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  alive: boolean;
}
interface Core {
  trigger?: 'STEAM';
  id: string;
  x: number;
  y: number;
  radius: number;
  heat: number;
  acid: number;
  destroyed: boolean;
  struck: boolean;
}
export class PuzzleEntities {
  readonly sensors: (SensorZone & { currentCount: number; active: boolean })[];
  readonly balls: Ball[];
  readonly cores: Core[];
  readonly embers: { x: number; y: number; out: boolean }[];
  won = false;
  failed = false;
  private readonly pool;
  private readonly previous;
  private readonly hit;
  constructor(
    private sim: SimulationEngine,
    private setup: PuzzleSetup,
  ) {
    this.sensors = setup.sensors.map((s) => ({ ...s, currentCount: 0, active: false }));
    this.cores = (setup.cores ?? []).map((c) => ({
      ...c,
      radius: c.radius ?? 4,
      heat: 20,
      acid: 0,
      destroyed: false,
      struck: false,
    }));
    this.balls = (setup.balls ?? []).map((b) => ({ ...b, vx: 0, vy: 0, alive: true }));
    this.embers = (setup.embers ?? []).map((e) => ({ ...e, out: false }));
    this.pool = sim.particles;
    this.previous = this.pool.onShardContact;
    this.hit = (x: number, y: number, speed: number, m: number) => {
      if (speed >= 1.5 && (m === M.ICE || m === M.CRYSTAL))
        for (const c of this.cores)
          if (!c.destroyed && !c.trigger && (x - c.x) ** 2 + (y - c.y) ** 2 <= c.radius ** 2) {
            c.struck = true;
            return true;
          }
      return this.previous?.(x, y, speed, m);
    };
    this.pool.onShardContact = this.hit;
    this.conditionSurfaces();
    this.sampleSensors();
  }
  dispose() {
    if (this.pool.onShardContact === this.hit) this.pool.onShardContact = this.previous;
  }
  private conditionSurfaces() {
    const w = this.sim.world;
    for (const t of this.setup.thermostats ?? [])
      for (let y = Math.max(0, t.y); y < Math.min(w.height, t.y + t.h); y++)
        for (let x = Math.max(0, t.x); x < Math.min(w.width, t.x + t.w); x++) {
          const i = y * w.width + x;
          if (w.mat[i] === M.METAL) w.temp[i] = t.temperature;
        }
    for (const e of this.embers) {
      if (e.out) continue;
      const i = e.y * w.width + e.x;
      let wet = false;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const x = e.x + dx,
            y = e.y + dy;
          if (x >= 0 && x < w.width && y >= 0 && y < w.height && w.mat[y * w.width + x] === M.WATER)
            wet = true;
        }
      if (wet) {
        e.out = true;
        if (w.mat[i] === M.WOOD) {
          w.flags[i] &= ~M.BURNING;
          w.burn[i] = 0;
          w.temp[i] = 20;
        }
      } else {
        if (w.mat[i] !== M.WOOD) w.set(e.x, e.y, M.WOOD);
        this.sim.chemistry.ignite(i);
        if (w.flags[i] & M.BURNING) w.burn[i] = M.fuel[M.WOOD];
        w.temp[i] = Math.max(w.temp[i], 300);
      }
      this.sim.dirty.paint(e.x, e.y);
    }
  }
  private wall(x: number, y: number) {
    const w = this.sim.world;
    if (x < 0 || y < 0 || x >= w.width || y >= w.height) return true;
    const m = w.mat[y * w.width + x];
    return m !== M.AIR && m !== M.SPARK && (M.phase[m] === M.SOLID || M.phase[m] === M.POWDER);
  }
  // Sum shortest circle-to-cell separation normals. This gives a staircase
  // a downhill tangent instead of treating its corners as vertical box walls.
  private collide(b: Ball) {
    for (let pass = 0; pass < 5; pass++) {
      let nx = 0,
        ny = 0,
        depth = 0;
      for (let y = Math.floor(b.y - radius); y <= Math.floor(b.y + radius); y++)
        for (let x = Math.floor(b.x - radius); x <= Math.floor(b.x + radius); x++) {
          if (!this.wall(x, y)) continue;
          const dx = b.x - Math.max(x, Math.min(b.x, x + 1)),
            dy = b.y - Math.max(y, Math.min(b.y, y + 1)),
            d = Math.hypot(dx, dy);
          if (d >= radius || d < 0.00001) continue;
          const p = radius - d;
          nx += (dx / d) * p;
          ny += (dy / d) * p;
          depth = Math.max(depth, p);
        }
      const len = Math.hypot(nx, ny);
      if (len < 0.00001) break;
      nx /= len;
      ny /= len;
      b.x += nx * (depth + 0.0001);
      b.y += ny * (depth + 0.0001);
      const approach = b.vx * nx + b.vy * ny;
      if (approach < 0) {
        b.vx -= nx * approach * 1.05;
        b.vy -= ny * approach * 1.05;
      }
    }
  }
  private moveBall(b: Ball) {
    const w = this.sim.world;
    let water = 0,
      samples = 0;
    for (let dy = -4; dy <= 4; dy++)
      for (let dx = -4; dx <= 4; dx++)
        if (dx * dx + dy * dy <= 16) {
          const x = Math.floor(b.x + dx),
            y = Math.floor(b.y + dy);
          if (x < 0 || x >= w.width || y < 0 || y >= w.height) continue;
          const m = w.mat[y * w.width + x];
          samples++;
          if (m === M.LAVA) {
            b.alive = false;
            this.failed = true;
            return;
          }
          if (m === M.WATER) water++;
        }
    const immersed = water / Math.max(1, samples);
    b.vx *= 0.996 - 0.07 * immersed;
    b.vy = Math.min(5, Math.max(-4, (b.vy + 0.17 - 0.4 * immersed) * (1 - 0.1 * immersed)));
    const n = Math.max(1, Math.ceil(Math.hypot(b.vx, b.vy) / 0.65));
    for (let j = 0; j < n; j++) {
      b.x += b.vx / n;
      b.y += b.vy / n;
      this.collide(b);
    }
  }
  private stepCore(c: Core) {
    const w = this.sim.world,
      r = c.radius + 1;
    let hot = 20,
      fire = false,
      charged = false,
      acid = false,
      steam = false;
    for (let y = Math.max(0, Math.floor(c.y - r)); y <= Math.min(w.height - 1, Math.ceil(c.y + r)); y++)
      for (
        let x = Math.max(0, Math.floor(c.x - r));
        x <= Math.min(w.width - 1, Math.ceil(c.x + r));
        x++
      ) {
        if ((x - c.x) ** 2 + (y - c.y) ** 2 > r * r) continue;
        const i = y * w.width + x,
          m = w.mat[i],
          f = w.flags[i];
        hot = Math.max(hot, w.temp[i]);
        fire ||= m === M.FIRE || m === M.LAVA || !!(f & M.BURNING);
        charged ||= m === M.SPARK || !!(f & M.ELECTRIC);
        acid ||= m === M.ACID;
        steam ||= m === M.STEAM;
      }
    c.heat += (hot - c.heat) * 0.22;
    c.acid = Math.max(0, c.acid + (acid ? 1 : -0.25));
    if (c.trigger === 'STEAM' ? steam : fire || charged || c.heat >= 135 || c.acid >= 3 || c.struck) {
      c.destroyed = true;
      this.sim.explodeFromSpell(c.x, c.y, 10, 1.1);
    }
  }
  private sampleSensors() {
    const w = this.sim.world;
    for (const s of this.sensors) {
      let n = 0;
      if (s.rule === 'DESTROY_CORE') {
        for (const c of this.cores)
          if (c.destroyed && (s.coreIds ? s.coreIds.includes(c.id) : inZone(s, c.x, c.y))) n++;
      } else if (s.rule === 'ENTITY_GOAL') {
        for (const b of this.balls)
          if (b.alive && (!s.entityId || s.entityId === b.id) && inZone(s, b.x, b.y)) n++;
      } else {
        for (let y = Math.max(0, s.y); y < Math.min(w.height, s.y + s.h); y++)
          for (let x = Math.max(0, s.x); x < Math.min(w.width, s.x + s.w); x++) {
            const i = y * w.width + x;
            if (
              s.rule === 'COLLECT_MAT'
                ? w.mat[i] === s.targetMat
                : w.mat[i] === M.FIRE || !!(w.flags[i] & M.BURNING)
            )
              n++;
          }
      }
      s.currentCount = n;
      s.active = s.rule === 'EXTINGUISH_AREA' ? n <= s.threshold : n >= s.threshold;
    }
    this.won = !this.failed && this.sensors.length > 0 && this.sensors.every((s) => s.active);
  }
  step() {
    this.conditionSurfaces();
    for (const c of this.cores) if (!c.destroyed) this.stepCore(c);
    for (const b of this.balls) if (b.alive) this.moveBall(b);
    this.sampleSensors();
  }
  light(field: LightField) {
    for (const l of this.setup.lights ?? []) {
      if (l.radius) field.point(l.x, l.y, l.r, l.g, l.b, l.radius);
      else field.emit(l.x, l.y, l.r, l.g, l.b);
    }
    for (const s of this.sensors)
      field.emit(s.x + 2, s.y + 2, s.active ? 55 : 235, s.active ? 250 : 140, s.active ? 135 : 34);
    for (const c of this.cores) if (!c.destroyed) field.emit(c.x, c.y, 255, 45, 88);
    for (const b of this.balls) if (b.alive) field.emit(b.x, b.y, 140, 220, 120);
  }
  draw(ctx: CanvasRenderingContext2D) {
    ctx.save();
    for (const s of this.sensors) {
      ctx.fillStyle = s.active ? '#6af5ad' : '#e9b262';
      ctx.globalAlpha = 0.72;
      for (let x = 0; x < s.w; x += 5) {
        ctx.fillRect(s.x + x, s.y, Math.min(2, s.w - x), 1);
        ctx.fillRect(s.x + x, s.y + s.h - 1, Math.min(2, s.w - x), 1);
      }
      for (let y = 0; y < s.h; y += 5) {
        ctx.fillRect(s.x, s.y + y, 1, Math.min(2, s.h - y));
        ctx.fillRect(s.x + s.w - 1, s.y + y, 1, Math.min(2, s.h - y));
      }
      ctx.globalAlpha = 1;
      ctx.fillRect(s.x + 1, s.y + 1, 3, 2);
      const progress =
        s.rule === 'EXTINGUISH_AREA'
          ? 1 / (1 + Math.max(0, s.currentCount - s.threshold))
          : Math.min(1, s.currentCount / Math.max(1, s.threshold));
      ctx.fillRect(s.x, s.y + s.h - 1, Math.round(progress * s.w), 1);
    }
    for (const c of this.cores)
      if (!c.destroyed) {
        const r = c.radius;
        for (let y = -r; y <= r; y++) {
          const h = r - Math.abs(y);
          ctx.fillStyle = Math.abs(y) < 2 ? '#fc5272' : '#b62e58';
          ctx.fillRect(c.x - h, c.y + y, 2 * h + 1, 1);
        }
        ctx.fillStyle = '#ffe6a0';
        ctx.fillRect(c.x - 1, c.y - 2, 2, 3);
      }
    for (const b of this.balls)
      if (b.alive) {
        const x = Math.round(b.x),
          y = Math.round(b.y);
        for (let dy = -3; dy <= 3; dy++) {
          const h = Math.floor(Math.sqrt(15 - dy * dy));
          ctx.fillStyle = dy < 0 ? '#f0e69d' : '#91a95e';
          ctx.fillRect(x - h, y + dy, h * 2 + 1, 1);
        }
        ctx.fillStyle = '#fff9d7';
        ctx.fillRect(x - 2, y - 2, 2, 2);
      }
    ctx.restore();
  }
}
