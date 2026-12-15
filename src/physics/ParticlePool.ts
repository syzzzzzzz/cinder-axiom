import { FOUNDATION } from '../core/TerrainHardness';
import type { RigidBodySystem } from './RigidBody2D';
import { DETACHED } from '../core/Acid';
import { lightFuel } from '../core/Combustion';
import type { AtmosphereField } from './AtmosphereField';
import * as M from '../core/materials';
import type { AirflowField } from './AirflowField';
import { GridWorld } from '../core/GridWorld';
import { DirtyChunkManager } from '../core/DirtyChunkManager';

export const CAPACITY = 4096,
  DEBRIS = 1,
  EMBER = 2;
const G = 0.13;
/** Fixed-capacity pool of world-space particles. Velocity is in pixels/tick; active/free lists reuse slots. */
export class ParticlePool {
  atmosphere?: AtmosphereField;
  airflow?: AirflowField;
  readonly x = new Float32Array(CAPACITY);
  readonly y = new Float32Array(CAPACITY);
  readonly vx = new Float32Array(CAPACITY);
  readonly vy = new Float32Array(CAPACITY);
  readonly mat = new Uint8Array(CAPACITY);
  readonly colorRGBA = new Uint32Array(CAPACITY);
  readonly life = new Uint16Array(CAPACITY);
  readonly kind = new Uint8Array(CAPACITY);
  readonly active = new Uint16Array(CAPACITY);
  private readonly windX = new Float32Array(CAPACITY);
  private readonly windY = new Float32Array(CAPACITY);
  private readonly dxWind = new Float32Array(CAPACITY);
  private readonly dyWind = new Float32Array(CAPACITY);
  private readonly free = new Uint16Array(CAPACITY);
  private readonly temp = new Int16Array(CAPACITY);
  readonly flags = new Uint8Array(CAPACITY);
  private readonly materialLife = new Uint8Array(CAPACITY);
  private readonly burn = new Uint16Array(CAPACITY);
  private readonly moisture = new Uint8Array(CAPACITY);
  private readonly acid = new Uint8Array(CAPACITY);
  private readonly flowDir = new Int8Array(CAPACITY);
  private readonly fraction = new Float32Array(CAPACITY);
  private readonly phaseHeat = new Float32Array(CAPACITY);
  private readonly light = new Uint32Array(CAPACITY);
  private readonly charge = new Uint32Array(CAPACITY);
  onShardContact?: (x: number, y: number, speed: number, mat: number) => boolean | void;
  count = 0;
  private admissionLimit = CAPACITY;
  get budget() { return this.admissionLimit; }
  setBudget(limit: number) {
    if (Number.isFinite(limit)) this.admissionLimit = Math.max(0, Math.min(CAPACITY, Math.floor(limit)));
  }
  private freeCount = 0;
  landed = 0;
  bounced = 0;
  ignited = 0;
  visiblePeak = 0;
  constructor(
    private world: GridWorld,
    private dirty: DirtyChunkManager,
  ) {
    this.clear();
  }
  clear() {
    this.count = this.landed = this.bounced = this.ignited = this.visiblePeak = 0;
    this.freeCount = CAPACITY;
    for (let i = 0; i < CAPACITY; i++) this.free[i] = CAPACITY - 1 - i;
  }
  private slot(x: number, y: number, vx: number, vy: number, life: number, kind: number) {
    if (!this.freeCount || this.count >= this.admissionLimit) return -1;
    const p = this.free[--this.freeCount];
    this.active[this.count++] = p;
    this.windX[p] = this.windY[p] = this.dxWind[p] = this.dyWind[p] = 0;
    this.x[p] = x;
    this.y[p] = y;
    this.vx[p] = vx;
    this.vy[p] = vy;
    this.life[p] = life;
    this.kind[p] = kind;
    this.visiblePeak = Math.max(this.visiblePeak, this.count);
    return p;
  }
  lift(i: number, vx: number, vy: number) {
    const w = this.world,
      m = w.mat[i];
    if (m === M.AIR || (w.flags[i] & FOUNDATION)) return false;
    const x = i % this.world.width,
      y = (i / this.world.width) | 0,
      p = this.slot(x + 0.5, y + 0.5, vx, vy, 100, DEBRIS);
    if (p < 0) return false;
    this.mat[p] = m;
    this.colorRGBA[p] = w.colorRGBA[i];
    w.settleClimate?.(i);
    this.temp[p] = w.temp[i];
    this.moisture[p] = w.moisture[i]; this.acid[p] = w.acidStrength[i]; this.flowDir[p] = w.flowDir[i];
    this.fraction[p] = w.tempFraction[i]; this.phaseHeat[p] = w.phaseHeat[i];
    this.flags[p] = w.flags[i] & ~M.MOVED;
    this.materialLife[p] = w.life[i];
    this.burn[p] = w.burn[i];
    this.light[p] = w.lightMetaRGBA[i];
    this.charge[p] = w.charge[i];
    w.set(x, y, M.AIR);
    this.dirty.touch(x, y);
    return true;
  }
  spark(x: number, y: number, vx: number, vy: number, life: number) {
    const p = this.slot(x, y, vx, vy, life, EMBER);
    if (p < 0) return;
    this.mat[p] = M.FIRE;
    this.colorRGBA[p] = M.burningColor;
    this.temp[p] = 720;
    this.flags[p] = M.BURNING;
  }
  private freeAt(a: number, p: number) {
    this.active[a] = this.active[--this.count];
    this.free[this.freeCount++] = p;
  }
  private touchFuel(i: number, heat: boolean, p: number) {
    if (!heat || i < 0 || !M.ignition[this.world.mat[i]]) return;
    const w = this.world;
    if (!lightFuel(w,i,this.atmosphere)) return;
    this.dirty.touch(i % this.world.width, (i / this.world.width) | 0);
    this.ignited++;
    if (this.kind[p] === EMBER) w.observations.emberIgnited(this.dxWind[p], this.dyWind[p], i, p);
  }
  private index(x: number, y: number) {
    return x >= 0 && x < this.world.width && y >= 0 && y < this.world.height
      ? (y | 0) * this.world.width + (x | 0)
      : -1;
  }
  private blockage(i: number) {
    if (i < 0) return true;
    const m = this.world.mat[i];
    return m !== M.AIR && M.phase[m] !== M.GAS;
  }
  private settle(p: number, rigid?: RigidBodySystem) {
    const w = this.world,
      x = this.x[p] | 0,
      y = this.y[p] | 0;
    for (let radius = 0; radius <= 4; radius++) {
      for (let yy = y - radius; yy <= y + radius; yy++)
        for (let xx = x - radius; xx <= x + radius; xx++) {
          if (radius && Math.abs(xx - x) !== radius && Math.abs(yy - y) !== radius) continue;
          const i = this.index(xx, yy);
          if (i < 0 || w.mat[i] !== M.AIR) continue;
          if (w.isBedrock(xx, yy) || rigid?.coversGrain(xx, yy)) continue;
          w.set(xx, yy, this.mat[p], true);
          w.moisture[i] = this.moisture[p]; w.acidStrength[i] = this.acid[p]; w.flowDir[i] = this.flowDir[p];
          w.tempFraction[i] = this.fraction[p]; w.phaseHeat[i] = this.phaseHeat[p];
          w.colorRGBA[i] = this.colorRGBA[p];
          w.temp[i] = this.temp[p];
          // A spent ballistic fragment is still a loose grain, not welded scenery.
          const loose = M.properties[this.mat[p]].loadBearing ? DETACHED : 0;
          w.flags[i] = this.flags[p] | M.MOVED | loose;
          w.life[i] = this.materialLife[p];
          w.burn[i] = this.burn[p];
          w.lightMetaRGBA[i] = this.light[p];
          w.charge[i] = this.charge[p];
          this.dirty.touch(xx, yy);
          this.landed++;
          return true;
        }
    }
    return false;
  }
  step(rigid?: RigidBodySystem) {
    let a = 0;
    while (a < this.count) {
      const p = this.active[a],
        x0 = this.x[p],
        y0 = this.y[p],
        ember = this.kind[p] === EMBER;
      if (this.life[p] > 0) this.life[p]--;
      if (ember && this.life[p] === 0) {
        this.freeAt(a, p);
        continue;
      }
      const wind = this.airflow;
      if (wind?.couplingEnabled) {
        const u = wind.velocityX(x0, y0), v = wind.velocityY(x0, y0);
        const drag = ember ? 0.12 : 0.035;
        if (u !== 0 || v !== 0) {
          if (ember) {
            const blast = wind.blastAt(x0,y0);
            this.windX[p] = (1-drag)*this.windX[p] + (blast ? u*drag : 0);
            this.windY[p] = (1-drag)*this.windY[p] + (blast ? v*drag : 0);
          }
          this.vx[p] += (u - this.vx[p]) * drag;
          this.vy[p] += (v - this.vy[p]) * drag;
        }
      }
      this.vy[p] = Math.min(6, this.vy[p] + (ember ? G * 0.65 : G));
      const vx = this.vx[p],
        vy = this.vy[p],
        steps = Math.max(1, Math.ceil(Math.max(Math.abs(vx), Math.abs(vy)) * 2));
      let x = x0,
        y = y0,
        hit = false,
        liquid = false;
      for (let n = 1; n <= steps; n++) {
        const nx = x0 + (vx * n) / steps,
          ny = y0 + (vy * n) / steps,
          i = this.index(nx, ny);
        if (this.blockage(i)) {
          hit = true;
          liquid = i >= 0 && M.phase[this.world.mat[i]] === M.LIQUID;
          this.touchFuel(i, ember || !!(this.flags[p] & M.BURNING) || this.temp[p] > 250,p);
          const bx = this.blockage(this.index(nx, y)),
            by = this.blockage(this.index(x, ny));
          if (bx || !by) this.vx[p] *= -0.55;
          else this.vx[p] *= 0.81;
          if (by || !bx) this.vy[p] *= -0.46;
          this.windX[p] = this.windY[p] = 0;
          this.bounced++;
          break;
        }
        x = nx;
        y = ny;
      }
      if (ember && !hit) {
        this.dxWind[p] += Math.sign(x-x0)*Math.max(0,Math.min(Math.abs(x-x0),Math.sign(x-x0)*this.windX[p]));
        this.dyWind[p] += Math.sign(y-y0)*Math.max(0,Math.min(Math.abs(y-y0),Math.sign(y-y0)*this.windY[p]));
      }
      if(!ember)this.world.tracePacket?.(x0,y0,x,y,this.mat[p],this.temp[p]+this.fraction[p]);
      this.world.chunks?.wakePixel(x, y);
      this.x[p] = x;
      this.y[p] = y;
      const debris = this.mat[p];
      if (!ember && this.onShardContact &&
          (debris === M.ICE || debris === M.CRYSTAL || debris === M.ROCK || debris === M.STONE)) {
        const speed = Math.hypot(x - x0, y - y0);
        if (speed >= 1.5) {
          const samples = Math.ceil(speed / 3);
          let consumed = false;
          for (let j = 1; j <= samples; j++)
            if (
              this.onShardContact(
                x0 + ((x - x0) * j) / samples,
                y0 + ((y - y0) * j) / samples,
                speed,
                this.mat[p],
              ) === true
            ) {
              consumed = true;
              break;
            }
          if (consumed) {
            this.freeAt(a, p);
            continue;
          }
        }
      }
      if (ember && hit) {
        if (liquid) this.life[p] = Math.min(this.life[p], 3);
      }
      if (!ember && (liquid || this.life[p] === 0 || (hit && Math.abs(vx) + Math.abs(vy) < 0.85))) {
        if (this.settle(p,rigid)) {
          this.freeAt(a, p);
          continue;
        }
        // A blocked material pixel remains in the pool and can settle once a gap opens.
        this.life[p] = 5;
      }
      a++;
    }
  }
}
