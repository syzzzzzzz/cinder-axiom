import { coefficients, calibrate } from '../core/WorldModifiers';
import { hardness, FOUNDATION, CRACKED, type BlastKind } from '../core/TerrainHardness';
import { impulseParticles } from './RigidDynamics';
import type { RigidBodySystem } from './RigidBody2D';
import { lightFuel, canLight } from '../core/Combustion';
import type { AtmosphereField } from './AtmosphereField';
import * as M from '../core/materials';
import { GridWorld } from '../core/GridWorld';
import { DirtyChunkManager } from '../core/DirtyChunkManager';
import { ParticlePool } from './ParticlePool';
import type { AirflowField } from './AirflowField';

const RAYS = 40,
  LIMIT = 10;
const rx = new Float32Array(RAYS),
  ry = new Float32Array(RAYS);
for (let k = 0; k < RAYS; k++) {
  const a = (k * Math.PI * 2) / RAYS;
  rx[k] = Math.cos(a);
  ry[k] = Math.sin(a);
}
const SHATTER_SIDE = 49; // radius capped at 24
// Local brittle fracture in game units. Tougher load-bearing blocks remain the structural solver's job.
const brittle = (m: number) => M.properties[m].loadBearing && M.properties[m].fractureStrength <= 0.3;
export class Explosions {
  private readonly frontier = new Int32Array(SHATTER_SIDE ** 2);
  private readonly seen = new Uint8Array(SHATTER_SIDE ** 2);
  atmosphere?: AtmosphereField;
  airflow?: AirflowField;
  rigid?: RigidBodySystem;
  transferMomentum = true;
  transferWind = true;
  onMaterialChange?: (kind: 'iceShatter' | 'crystalShatter' | 'woodBreak', x: number, y: number) => void;
  onImpact?: (kind: 'blast' | 'crystal', x: number, y: number, strength: number, radius?: number) => void;
  private readonly pending = new Int32Array(LIMIT);
  private pendingCount = 0;
  private readonly touched: Uint32Array;
  radiusScale = 1;
  velocityScale = 1;
  private serial = 0;
  private seed = 0xcb8a71ed;
  count = 0;
  radiusPeak = 0;
  centerX = 0;
  centerY = 0;
  wave = 0;
  waveRadius = 0;
  constructor(
    private w: GridWorld,
    private dirty: DirtyChunkManager,
    private pool: ParticlePool,
  ) {
    this.touched = new Uint32Array(w.size);
  }
  setSeed(seed: number) { this.seed = seed | 0 || 0xcb8a71ed; }
  clear() {
    calibrate(this.w, { flame: 1, rock: 1, magnet: 1 });
    this.radiusScale = this.velocityScale = 1;
    this.pendingCount = this.count = this.radiusPeak = this.wave = 0;
    this.setSeed(0xcb8a71ed);
  }
  begin() {
    this.pendingCount = this.count = this.radiusPeak = 0;
    if (this.wave > 0) this.wave--;
  }
  enqueue(i: number) {
    if (this.pendingCount === LIMIT) return false;
    this.pending[this.pendingCount++] = i;
    return true;
  }
  private roll() {
    let n = this.seed;
    n ^= n << 13;
    n ^= n >>> 17;
    n ^= n << 5;
    this.seed = n;
    return (n >>> 0) / 4294967296;
  }
  private write(x: number, y: number, m: number) {
    if (this.w.mat[y * this.w.width + x] === M.WOOD && m !== M.WOOD)
      this.onMaterialChange?.('woodBreak',x,y);
    this.w.set(x, y, m);
    const i = y * this.w.width + x;
    this.w.flags[i] = M.MOVED;
    if (m === M.FIRE) this.w.temp[i] = 920;
    this.dirty.touch(x, y);
  }
  private ignite(i: number) {
    if (!lightFuel(this.w,i,this.atmosphere)) return;
    this.dirty.touch(i % this.w.width, (i / this.w.width) | 0);
  }
  /** Fracture only the connected brittle cluster struck; walls screen adjacent pockets. */
  shatter(x: number, y: number, radius: number): number {
    const w = this.w;
    x = Math.floor(x);
    y = Math.floor(y);
    radius = Math.min(24, Math.max(1, Math.floor(radius)));
    if (
      !Number.isFinite(radius) ||
      x < 0 ||
      y < 0 ||
      x >= w.width ||
      y >= w.height ||
      w.isBedrock(x, y) || (w.flags[y * w.width + x] & FOUNDATION) || !brittle(w.mat[y * w.width + x])
    )
      return 0;
    const queue = this.frontier, seen = this.seen;
    seen.fill(0);
    seen[24 * SHATTER_SIDE + 24] = 1;
    queue[0] = y * w.width + x;
    let tail = 1;
    let removed = 0,
      crystals = 0, ice = 0;
    for (let k = 0; k < tail; k++) {
      const i = queue[k],
        px = i % w.width,
        py = (i / w.width) | 0,
        dx = px - x,
        dy = py - y,
        d = Math.hypot(dx, dy);
      const m = w.mat[i], strength = M.properties[m].fractureStrength;
      const a = d ? Math.atan2(dy, dx) : this.roll() * Math.PI * 2,
        v = (3 + this.roll() * 3) * this.velocityScale * (1.2 - strength);
      const crystal = m === M.CRYSTAL;
      if (!this.pool.lift(i, Math.cos(a) * v, Math.sin(a) * v - 1)) continue;
      removed++;
      if (crystal) crystals++;
      if (m === M.ICE) ice++;
      for (let dir = 0; dir < 4; dir++) {
        const nx = px + (dir === 0 ? -1 : dir === 1 ? 1 : 0);
        const ny = py + (dir === 2 ? -1 : dir === 3 ? 1 : 0);
        if (
          nx < 0 ||
          ny < 0 ||
          nx >= w.width ||
          ny >= w.height ||
          (nx - x) ** 2 + (ny - y) ** 2 > radius * radius
        )
          continue;
        const j = ny * w.width + nx;
        const local = (24 + ny - y) * SHATTER_SIDE + (24 + nx - x);
        if (!seen[local] && !w.isBedrock(nx, ny) && !(w.flags[j] & FOUNDATION) && brittle(w.mat[j])) {
          seen[local] = 1;
          queue[tail++] = j;
        }
      }
    }
    if (crystals) this.onMaterialChange?.('crystalShatter',x,y);
    if (ice) this.onMaterialChange?.('iceShatter',x,y);
    if (crystals >= 18) this.onImpact?.('crystal', x, y, Math.min(48, crystals));
    return removed;
  }
  triggerExplosion(cx: number, cy: number, radius: number, power: number,
    kind: BlastKind = radius >= 12 && power >= 1 ? 'demolition' : 'combat', fromX = cx, fromY = cy) {
    const w = this.w;
    if (
      !Number.isFinite(cx) ||
      !Number.isFinite(cy) ||
      !Number.isFinite(radius) ||
      !Number.isFinite(power)
    )
      return;
    const { rock, flame } = coefficients(w);
    power *= flame;
    const inputPower = power;
    cx |= 0;
    cy |= 0;
    radius = Math.max(2, Math.round(Math.min(32, radius) * this.radiusScale));
    power = Math.max(0.2, Math.min(3, power));
    if (cx < 0 || cy < 0 || cx >= this.w.width || cy >= this.w.height) return;
    const heavy = kind === 'demolition';
    const grade = hardness(w, cy * w.width + cx);
    // Detonate against, not inside, an intact wall. Do not seed blast rays on its far side.
    if (grade === 'foundation' || (!heavy && grade === 'masonry') || w.isBedrock(cx, cy)) {
      if (!Number.isInteger(fromX) || !Number.isInteger(fromY) || w.isBedrock(fromX, fromY) ||
          Math.abs(cx - fromX) > 1 || Math.abs(cy - fromY) > 1 ||
          hardness(w, fromY * w.width + fromX) !== 'fragile') return;
      cx = fromX; cy = fromY;
    }
    if(this.transferMomentum){
      impulseParticles(this.pool,cx,cy,radius,power);
      this.rigid?.radialImpulse(cx,cy,radius,power);
    }
    if (this.transferWind) this.airflow?.impulse(cx, cy, radius, power,true);
    this.onImpact?.('blast', cx, cy, Math.max(inputPower, radius * power), radius);
    this.count++;
    this.radiusPeak = Math.max(this.radiusPeak, radius);
    this.wave = 13;
    this.waveRadius = radius;
    this.centerX = cx;
    this.centerY = cy;
    this.serial = (this.serial + 1) >>> 0;
    if (this.serial === 0) {
      this.touched.fill(0);
      this.serial = 1;
    }
    this.shatter(cx, cy, Math.max(2, radius >> 1));
    const center = cy*w.width+cx;
    if (!M.ignition[w.mat[center]] || canLight(w,center,this.atmosphere)) this.write(cx, cy, M.FIRE);
    for (let k = 0; k < RAYS; k++) {
      const dx = rx[k],
        dy = ry[k];
      let energy = power,
        last = -1;
      for (let d = 1; d <= radius && energy > 0; d++) {
        const x = Math.round(cx + dx * d),
          y = Math.round(cy + dy * d);
        if (x < 0 || y < 0 || x >= this.w.width || y >= this.w.height) break;
        const i = y * this.w.width + x;
        if (w.isBedrock(x, y)) break;
        if (i === last) continue;
        last = i;
        const m = w.mat[i], tier = hardness(w, i);
        if (tier === 'foundation' || (!heavy && tier === 'masonry')) break;
        energy -= power / (radius + 2);
        // Game material costs, not a real-world blast model.
        if (m === M.CERAMIC || (m === M.STONE && (w.flags[i] & (M.BAKED_MUD | CRACKED)))) {
          energy -= .24 * (m === M.STONE ? rock : 1);
          if (energy > 0) {
            this.write(x, y, M.SAND);
            this.pool.lift(i, dx * this.velocityScale, (dy - 0.6) * this.velocityScale);
          }
          continue;
        }
        if (m === M.STONE || m === M.OBSIDIAN || m === M.METAL) {
          // A contact blast chips masonry, while distant rock still screens the wake.
          if (heavy && m === M.STONE && (w.width > M.W || w.height > M.H) && d <= 3 / rock && power >= rock) {
            this.write(x, y, M.ROCK);
            this.pool.lift(i, dx * 2 * this.velocityScale, (dy * 2 - 0.8) * this.velocityScale);
          }
          energy -= m === M.OBSIDIAN ? 2.4 : m === M.METAL ? 1.55 : 1.55 * rock;
          continue;
        }
        if (m === M.WATER) {
          energy -= 0.32;
          continue;
        }
        if (m === M.ROCK || m === M.GLASS) energy -= m === M.ROCK ? .25 * rock : .25;
        if (this.touched[i] === this.serial || energy <= 0) continue;
        this.touched[i] = this.serial;
        if (brittle(m)) {
          this.shatter(x, y, Math.max(2, Math.min(8, (radius - d) >> 1)));
          energy -= 0.24;
          continue;
        }
        if (m === M.GUNPOWDER) {
          if (!canLight(w,i,this.atmosphere)) continue;
          if (d <= 2) this.write(x, y, this.roll() < 0.6 ? M.FIRE : M.SMOKE);
          else this.ignite(i);
          continue;
        }
        if (
          d <= 3 && (!M.ignition[m] || canLight(w,i,this.atmosphere)) &&
          (m === M.AIR || m === M.FIRE || m === M.SMOKE || m === M.WOOD || m === M.OIL || m === M.GLASS)
        ) {
          if (m !== M.AIR || this.roll() < 0.75) this.write(x, y, this.roll() < 0.61 ? M.FIRE : M.SMOKE);
        } else if (m === M.SAND || m === M.WOOD || m === M.ROCK || m === M.OIL || m === M.LAVA) {
          if ((m === M.WOOD || m === M.OIL) && this.roll() < 0.68) this.ignite(i);
          const v = (2.4 + 2.2 * this.roll()) * (0.7 + energy * 0.32);
          if (
            this.pool.lift(
              i,
              (dx * v + (this.roll() - 0.5) * 0.8) * this.velocityScale,
              (dy * v - 1.15) * this.velocityScale,
            ) &&
            m === M.WOOD
          )
            this.onMaterialChange?.('woodBreak',x,y);
        } else if (m === M.GLASS && this.roll() < 0.55) this.write(x, y, M.SMOKE);
      }
      if (k % 2 === 0) {
        // Embers originate at the flash, so a blast ray never teleports sparks through a wall.
        const v = 2.3 + this.roll() * 3.4;
        this.pool.spark(cx + 0.5, cy + 0.5, dx * v, dy * v - 1.4, 23 + ((this.roll() * 29) | 0));
      }
    }
  }
  flush() {
    for (let k = 0; k < this.pendingCount; k++) {
      const i = this.pending[k];
      if (this.w.mat[i] !== M.GUNPOWDER || !canLight(this.w,i,this.atmosphere)) continue;
      this.triggerExplosion(i % this.w.width, (i / this.w.width) | 0, 14, 1.35);
    }
    this.pendingCount = 0;
  }
}
