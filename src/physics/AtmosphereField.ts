import { STARVED as LOW, inertAirCapacity, exposedFuel } from '../core/Combustion';
import type { GridWorld } from '../core/GridWorld';
import type { DirtyChunkManager } from '../core/DirtyChunkManager';
import * as M from '../core/materials';
import type { AirflowField } from './AirflowField';
import type { ParticlePool } from './ParticlePool';
import { ClimateInlets } from './ClimateInlets';
import { AtmosphereRooms } from './AtmosphereRooms';
import { SteamPressure } from './SteamPressure';

const SMOLDER = 32;


/** Two dimensionless gas scalars, stored in world-aligned cells so moving the camera does not move gas. */
export class AtmosphereField {
  enabled = true;
  readonly oxygen: Float32Array;
  readonly fuelGas: Float32Array;
  readonly climateInlets: ClimateInlets;
  readonly steam: SteamPressure;
  readonly width: number;
  private readonly rooms: AtmosphereRooms;
  private readonly oNext: Float32Array;
  private readonly fNext: Float32Array;
  private readonly sealedFuel: Uint8Array;
  private readonly ether: Float32Array;
  private readonly eNext: Float32Array;
  private etherActiveUntil = -1;
  private readonly flashQueue = new Uint16Array(49*49);
  private readonly flashSeen = new Uint8Array(49*49);
  private remaining = 0;
  private tick = 0;
  private flashCells: { x: number; y: number; tick: number }[] = [];
  inFlash(x: number, y: number, w: number, h: number) {
    return this.flashCells.some(c => this.tick - c.tick <= 40
      && c.x >= x && c.y >= y && c.x < x + w && c.y < y + h);
  }
  private ox = -1;
  private oy = -1;
  backdrafts = 0;
  smolders = 0;
  lastBackdraft: { x: number; y: number; tick: number; oxygen: number; fuel: number; temp: number } | null =
    null;
  constructor(
    private readonly w: GridWorld,
    private readonly g: AirflowField,
    private readonly dirty: DirtyChunkManager,
    particles: ParticlePool,
  ) {
    this.width = Math.ceil(w.width / 4);
    const n = this.width * Math.ceil(w.height / 4);
    this.oxygen = new Float32Array(n).fill(1);
    this.climateInlets = new ClimateInlets(w,g,this.oxygen,this.width);
    this.fuelGas = new Float32Array(n);
    this.ether = new Float32Array(n);
    this.sealedFuel = new Uint8Array(n);
    this.rooms = new AtmosphereRooms(g);
    this.steam = new SteamPressure(w, g, this.rooms, particles, dirty);
    this.oNext = new Float32Array(g.width * g.height);
    this.fNext = new Float32Array(this.oNext.length);
    this.eNext = new Float32Array(this.oNext.length);
  }
  clear() {
    this.etherActiveUntil = -1;
    this.climateInlets.clear();
    this.oxygen.fill(1);
    this.fuelGas.fill(0); this.ether.fill(0);
    this.sealedFuel.fill(0);
    this.steam.clear();
    this.rooms.invalidate();
    this.smolders = this.backdrafts = this.remaining = this.tick = 0;
    this.lastBackdraft = null;
    this.flashCells = [];
  }
  private wi(x: number, y: number) {
    return (x >> 2) + (y >> 2) * this.width;
  }
  oxygenAt(x: number, y: number) {
    return this.oxygen[this.wi(x, y)] ?? 1;
  }
  displace(x: number, y: number) {
    if (!this.enabled) return;
    const k = this.wi(x,y);
    const limit = inertAirCapacity(this.w,x,y);
    if (this.oxygen[k] <= limit) return;
    this.oxygen[k] = limit;
    this.remaining = 240;
    this.w.chunks?.wakePixel(x,y);
  }
  seedChamber(x:number,y:number,width:number,height:number,oxygen=0.30) {
    this.w.chunks?.wakeRect(x, y, x + width, y + height);
    this.climateInlets.add(x,y,width,height,oxygen);
    this.remaining=240;
  }
  openVent(x:number,y:number,dx:number,dy:number) {
    this.w.chunks?.wakePixel(x, y);
    this.climateInlets.vent(x,y,dx,dy);
    this.rooms.invalidate(); this.remaining=240;
  }
  fuelAt(x: number, y: number) {
    return this.fuelGas[this.wi(x, y)] ?? 0;
  }
  quenchPulse(x: number, y: number, pressure = 2) {
    this.g.impulse(x, y, 10, 1.8);
    if (this.enabled) this.steam.phase(x, y, pressure);
  }
  feedVapor(x: number, y: number, amount: number, ether: boolean) {
    if (!this.enabled) return false;
    const k = this.wi(x, y);
    this.remaining = 240;
    this.w.chunks?.wakePixel(x, y);
    const previous = this.fuelGas[k];
    this.fuelGas[k] = Math.min(1, previous + amount);
    if (!ether) this.w.observations.gasAdded(previous, this.fuelGas[k], x, y);
    if (ether) {
      this.etherActiveUntil = this.tick + 240;
      this.ether[k] = Math.min(1,this.ether[k]+amount);
    }
    else {
      this.oxygen[k] = Math.max(0, this.oxygen[k] - 0.018);
      if (this.oxygen[k] < LOW) {
        const j = this.airCell(x,y), id = j < 0 ? 0 : this.rooms.label[j];
        if (id && !this.rooms.open[id]) this.sealedFuel[k] = 1;
      }
    }
    return true;
  }
  vaporFlash(x: number, y: number) {
    if (!this.enabled || this.tick > this.etherActiveUntil || this.fuelAt(x,y) <= 0.35) return false;
    if (this.oxygenAt(x,y) < LOW) return false;
    const w = this.w;
    const ignition = y*w.width+x;
    if ((w.mat[ignition] === M.SPARK || (w.flags[ignition] & M.ELECTRIC)) && this.ether[this.wi(x,y)] > 0.02)
      w.observations.event('etherSpark', ignition, M.ETHER);
    this.g.impulse(x, y, 24, 0.65);
    // Traverse connected gas only; solid partitions screen both the flash and its pressure front.
    const seen = this.flashSeen, q = this.flashQueue, center = 24 * 49 + 24;
    seen.fill(0); seen[center] = 1; q[0] = center;
    for (let head = 0, tail = 1; head < tail; head++) {
      const pos = q[head], dx = pos % 49 - 24, dy = Math.floor(pos / 49) - 24;
      const xx = x + dx, yy = y + dy, i = yy*w.width+xx;
      const k = this.wi(xx,yy);
      if (this.oxygen[k] < LOW) continue;
      if (this.fuelGas[k] > 0.02) {
        this.fuelGas[k] = this.ether[k] = 0;
        if (w.mat[i] === M.AIR || w.mat[i] === M.SPARK) {
          w.reactAt(xx,yy,M.FIRE);
          w.flags[i] |= M.MOVED;
          this.dirty.touch(xx,yy);
        }
      }
      for (let d = 0; d < 4; d++) {
        const a = dx + (d === 0 ? -1 : d === 1 ? 1 : 0), b = dy + (d === 2 ? -1 : d === 3 ? 1 : 0);
        if (a*a+b*b > 576 || x+a < 0 || y+b < 0 || x+a >= w.width || y+b >= w.height) continue;
        const next = (b+24)*49+a+24;
        if (seen[next]) continue;
        seen[next] = 1;
        const m = w.mat[(y+b)*w.width+x+a];
        if (m === M.AIR || M.phase[m] === M.GAS || m === M.SPARK) q[tail++] = next;
      }
    }
    return true;
  }
  private airCell(x: number, y: number) {
    const g = this.g,
      cx = (x - g.originX) >> 2,
      cy = (y - g.originY) >> 2;
    if (cx < 0 || cy < 0 || cx >= g.width || cy >= g.height) return -1;
    const i = cx + cy * g.width;
    if (!g.solidMask[i]) return i;
    // Fuel in a surface pixel exchanges with the gas on its own exposed face.
    for (let k = 0; k < 4; k++) {
      const dx = k === 0 ? 0 : k === 1 ? -1 : k === 2 ? 1 : 0;
      const dy = k === 0 ? -1 : k === 3 ? 1 : 0;
      for (let n = 1; n <= 4; n++) {
        const xx = x + n * dx,
          yy = y + n * dy,
          m = this.w.mat[yy * this.w.width + xx];
        if (xx < g.originX || yy < g.originY || xx >= this.w.width || yy >= this.w.height) break;
        if (m !== M.AIR && M.phase[m] !== M.GAS) break;
        const bx = (xx - g.originX) >> 2,
          by = (yy - g.originY) >> 2;
        if (bx >= g.width || by >= g.height) break;
        const j = bx + by * g.width;
        if (!g.solidMask[j]) return j;
      }
    }
    return -1;
  }
  /** Called only from chemistry's actual active fire/fuel pixels, before ignition/spread. */
  react(x: number, y: number, i: number) {
    if (!this.enabled) return false;
    const w = this.w,
      m = w.mat[i],
      burning = !!(w.flags[i] & M.BURNING);
    if (m !== M.FIRE && !burning && w.temp[i] < 180 && !(w.flags[i] & SMOLDER)) return false;
    const j = this.airCell(x, y);
    const g = this.g;
    const k = j < 0 ? this.wi(x,y) : this.wi(g.originX + (j % g.width) * 4, g.originY + Math.floor(j / g.width) * 4);
    this.remaining = 240;
    this.w.chunks?.wakeFootprint(x-4, y-4, x+4, y+4);
    const o = exposedFuel(w,i) ? this.oxygen[k] : 0;
    if (o < LOW && (m === M.FIRE || burning || w.temp[i] > 180)) {
      if (m === M.FIRE || burning) w.observations.event('oxygenStarved', i, m);
      if (m === M.FIRE) {
        const temp = w.temp[i];
        w.reactAt(x, y, M.SMOKE);
        w.temp[i] = temp;
      } else {
        if (!(w.flags[i] & SMOLDER)) this.smolders++;
        w.flags[i] = (w.flags[i] & ~M.BURNING) | SMOLDER;
        const chars = m === M.WOOD || m === M.STICKY_TAR;
        const pyrolyzes = (chars || m === M.OIL) && w.temp[i] >= M.ignition[m];
        if (pyrolyzes) {
          w.traceProcess?.(i,2,0);
          // Static wood and non-aging liquid fuel use life as a finite spent volatile budget.
          if (++w.life[i] >= 64) {
            const t = w.temp[i]; w.reactAt(x,y,chars ? M.CHARCOAL : M.SMOKE); w.temp[i] = t;
            this.dirty.touch(x,y);
            return true;
          }
          this.fuelGas[k] = Math.min(1, this.fuelGas[k] + 0.09);
          const id = this.rooms.label[j];
          if (id && !this.rooms.open[id]) this.sealedFuel[k] = 1;
        }
        // Snuff the flame, not the remaining fuel: relighting cannot mint a fresh parcel.
        w.colorRGBA[i] = 0xff171f57;
        w.lightMetaRGBA[i] = (M.meta(m) & 0xff000000) | 0x02052e;

      }
      this.dirty.touch(x, y);
      return true;
    }
    if (w.flags[i] & SMOLDER) {
      w.flags[i] &= ~SMOLDER;
      w.colorRGBA[i] = M.color(m, x, y);
      w.lightMetaRGBA[i] = M.meta(m);
    }
    if (m === M.FIRE || burning) {
      const id = this.rooms.label[j];
      // A well ventilated connected hall represents a deeper air column than an enclosed pocket.
      const uptake = id && this.rooms.open[id] && !this.sealedFuel[k] ? 0.08 : 1;
      this.oxygen[k] = Math.max(0, o - uptake * (m === M.FIRE ? 0.025 : 0.018));
    }
    return false;
  }
  private flash(i: number, k: number, x: number, y: number) {
    const g = this.g,
      w = this.w;
    let hot = 0;
    for (let yy = Math.max(0, y - 3); yy <= Math.min(w.height - 1, y + 3); yy++) {
      for (let xx = Math.max(0, x - 3); xx <= Math.min(w.width - 1, x + 3); xx++)
        hot = Math.max(hot, w.temp[yy * w.width + xx]);
    }
    if (hot <= 260) return;
    this.lastBackdraft = { x, y, tick: this.tick, oxygen: this.oxygen[k], fuel: this.fuelGas[k], temp: hot };
    this.backdrafts++;
    w.observations.event('backdraft', y * w.width + x);
    this.flashCells = this.flashCells.filter(c => this.tick - c.tick <= 40).slice(-180);
    // Burn the local gas packet, not the whole cavern. Follow its fresh-air gradient through the opening.
    let dir = 0,
      best = -1;
    for (let d = 0; d < 4; d++) {
      const dx = d === 0 ? 1 : d === 1 ? -1 : 0,
        dy = d === 2 ? 1 : d === 3 ? -1 : 0;
      const j = i + dx + dy * g.width;
      if (j < 0 || j >= g.solidMask.length || g.solidMask[j]) continue;
      const v = this.oxygenAt(x + 4 * dx, y + 4 * dy);
      if (v > best) {
        best = v;
        dir = d;
      }
    }
    const dx = dir === 0 ? 1 : dir === 1 ? -1 : 0,
      dy = dir === 2 ? 1 : dir === 3 ? -1 : 0;
    for (let yy = -2; yy <= 2; yy++)
      for (let xx = -2; xx <= 2; xx++) {
        const a = x + xx * 4,
          b = y + yy * 4;
        const j = i + xx + yy * g.width;
        if (a < 0 || b < 0 || a >= w.width || b >= w.height || this.rooms.label[i] !== this.rooms.label[j])
          continue;
        const q = this.wi(a, b);
        this.fuelGas[q] *= 0.08; this.ether[q] *= 0.08;
        this.oxygen[q] *= 0.5;
        this.sealedFuel[q] = 0;
      }
    for (let s = -1; s <= 1; s++)
      for (let n = 0; n < 15; n++) {
        const xx = x + n * dx + s * dy,
          yy = y + n * dy + s * dx;
        if (xx < 0 || yy < 0 || xx >= w.width || yy >= w.height) break;
        const m = w.mat[xx + yy * w.width];
        if (m !== M.AIR && M.phase[m] !== M.GAS) break;
        this.flashCells.push({ x: xx, y: yy, tick: this.tick });
        w.reactAt(xx, yy, M.FIRE);
        this.dirty.paint(xx, yy);
        this.dirty.touch(xx, yy);
      }
    g.impulse(x, y, 11, 1.3);
    g.wake(x, y, dx * 6, dy * 6);
  }
  step(tick: number) {
    this.tick = tick;
    if (this.g.devices.fans) this.remaining=Math.max(this.remaining,2);
    if (this.ox !== this.g.originX || this.oy !== this.g.originY) {
      this.ox = this.g.originX;
      this.oy = this.g.originY;
      this.remaining = Math.max(1, this.remaining);
    }
    if (!this.enabled || (!this.remaining && !this.steam.active)) return;
    this.climateInlets.step();
    this.rooms.update();
    this.steam.step();
    if (!this.remaining) return;
    this.remaining--;
    const g = this.g,
      width = g.width,
      height = g.height,
      stride = this.width;
    const ox = g.originX >> 2,
      oy = g.originY >> 2,
      o = this.oxygen,
      f = this.fuelGas;
    for (let y = 0, i = 0; y < height; y++) {
      const ambient=this.w.depthGradient?.oxygen[Math.min(this.w.height-1,(oy+y)*4+2)] ?? 1;
      for (let x = 0; x < width; x++, i++) {
        const k = ox + x + (oy + y) * stride;
        const px = (ox + x) * 4, py = (oy + y) * 4;
        if (this.w.chunks && !this.w.chunks.isAwake(px, py) && !this.w.depthGradient &&
            o[k] === 1 && !f[k] && !this.ether[k]) {
          this.oNext[i] = 1; this.fNext[i] = this.eNext[i] = 0;
          continue;
        }
        if (g.solidMask[i] || !x || !y || x === width - 1 || y === height - 1) {
          // Never put a fresh-air reservoir inside a solid cell (especially one about to be removed).
          const sealed=this.climateInlets.isolated(k);
          this.oNext[i] = g.solidMask[i] || sealed ? o[k]
            : this.w.depthGradient ? o[k]+0.012*(ambient-o[k]) : 1;
          this.eNext[i] = g.solidMask[i] ? this.ether[k] : 0;
          this.fNext[i] = g.solidMask[i] ? f[k] : 0;
          continue;
        }
        if (
          ambient === 1 && o[k] === 1 &&
          f[k] === 0 &&
          o[k - 1] === 1 &&
          o[k + 1] === 1 &&
          o[k - stride] === 1 &&
          o[k + stride] === 1 &&
          !f[k - 1] &&
          !f[k + 1] &&
          !f[k - stride] &&
          !f[k + stride] &&
          !g.vx[i] &&
          !g.vy[i] &&
          !g.vx[i - 1] &&
          !g.vy[i - width]
        ) {
          this.eNext[i] = 0;
          this.oNext[i] = 1;
          this.fNext[i] = 0;
          continue;
        }
        if (this.remaining === 0 && ((o[k] > 0 && o[k] < 0.9999) || f[k] > 0.0001)) this.remaining = 1;
        const a = !g.solidMask[i - 1],
          b = !g.solidMask[i + 1],
          c = !g.solidMask[i - width],
          d = !g.solidMask[i + width];
        const room = this.rooms.label[i],
          vent = this.rooms.open[room] && this.sealedFuel[k];
        // Backtrace with limited, wall-clipped bilinear sampling. Disallow diagonal-only passage at corners.
        const vx = (g.vx[i] + g.vx[i - 1]) * 0.125,
          vy = (g.vy[i] + g.vy[i - width]) * 0.125;
        const ax = vx > 0 ? -1 : 1,
          ay = vy > 0 ? -1 : 1;
        const fx = (ax < 0 ? a : b) ? Math.min(0.95, Math.abs(vx)) : 0;
        const fy = (ay < 0 ? c : d) ? Math.min(0.95, Math.abs(vy)) : 0;
        const corner = fx && fy && !g.solidMask[i + ax + ay * width] ? fx * fy : 0;
        const wx = fx * (1 - fy),
          wy = fy * (1 - fx),
          rest = 1 - wx - wy - corner;
        let de = 0;
        let dox = 0,
          df = 0;
        for (let n = 0; n < 4; n++) {
          if (!(n === 0 ? a : n === 1 ? b : n === 2 ? c : d)) continue;
          const off = n === 0 ? -1 : n === 1 ? 1 : n === 2 ? -stride : stride;
          dox += o[k + off] - o[k];
          df += f[k + off] - f[k];
          de += this.ether[k+off]-this.ether[k];
          if (vent && o[k + off] > o[k] + 0.08) {
            const force = 2 * (o[k + off] - o[k]);
            g.wake(
              g.originX + x * 4 + 2,
              g.originY + y * 4 + 2,
              n === 0 ? force : n === 1 ? -force : 0,
              n === 2 ? force : n === 3 ? -force : 0,
            );
          }
        }
        const sampleO =
          rest * o[k] + wx * o[k + ax] + wy * o[k + ay * stride] + corner * o[k + ax + ay * stride];
        const sampleF =
          rest * f[k] + wx * f[k + ax] + wy * f[k + ay * stride] + corner * f[k + ax + ay * stride];
        const e = this.ether;
        const se = rest*e[k] + wx*e[k+ax] + wy*e[k+ay*stride] + corner*e[k+ax+ay*stride];
        this.eNext[i] = Math.max(0,0.8*se+0.2*e[k]+0.045*de);
        this.oNext[i] = Math.min(1, Math.max(0, 0.8 * sampleO + 0.2 * o[k] + 0.045 * dox));
        const inlet = g.devices.fans?g.devices.volume[i]:0;
        if (inlet>0) this.oNext[i]+=(ambient-this.oNext[i])*Math.min(.9,.3*inlet);
        if (this.w.depthGradient && this.rooms.open[room] && !this.climateInlets.isolated(k))
          this.oNext[i]+=(ambient-this.oNext[i])*0.006;
        this.fNext[i] = Math.min(1, Math.max(0, 0.8 * sampleF + 0.2 * f[k] + 0.045 * df));
      }
    }
    for (let y = 0; y < height; y++) {
      const k = ox + (oy + y) * stride,
        row = y * width;
      for (let x = 0; x < width; x++) {
        const j = row + x, dest = k + x;
        if (o[dest] === this.oNext[j] && this.ether[dest] === this.eNext[j] && f[dest] === this.fNext[j]) continue;
        // A tiny oxygen-only relaxation of the depth profile is not a CA event.
        // Still commit every float, and never suppress a combustion threshold crossing.
        const old = o[dest], next = this.oNext[j];
        const fuel = f[dest], fn = this.fNext[j], ether = this.ether[dest], en = this.eNext[j];
        if (!this.w.depthGradient || Math.abs(old-next) >= 0.005 || Math.abs(fuel-fn) >= 0.005 ||
          Math.abs(ether-en) >= 0.005 || (old < LOW) !== (next < LOW) || (old > 0.38) !== (next > 0.38) ||
          (fuel > 0.35) !== (fn > 0.35) || (fuel > 0.45) !== (fn > 0.45) ||
          (fuel > 0.02) !== (fn > 0.02) || (ether > 0.02) !== (en > 0.02)) {
          const px = (ox+x)*4, py = (oy+y)*4;
          this.w.chunks?.wakeFootprint(px-1,py-1,px+4,py+4);
        }
        o[dest] = this.oNext[j];
        this.ether[dest] = this.eNext[j];
        f[dest] = this.fNext[j];
      }
    }
    for (let y = 1; y < height - 1; y++)
      for (let x = 1; x < width - 1; x++) {
        const k = ox + x + (oy + y) * stride,
          i = x + y * width;
        if (!this.sealedFuel[k] || o[k] <= 0.38 || f[k] <= 0.45 || !this.rooms.open[this.rooms.label[i]])
          continue;
        this.flash(i, k, g.originX + x * 4 + 2, g.originY + y * 4 + 2);
      }
  }
}
