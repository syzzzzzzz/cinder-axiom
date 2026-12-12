import type { GridWorld } from '../core/GridWorld';
import type { DirtyChunkManager, Rects } from '../core/DirtyChunkManager';
import { WindDevices } from './WindDevices';
import { WindTracers } from './WindTracers';
import { WindThermalField } from './WindThermalField';
import { AirflowGrid } from './AirflowGrid';
import { AirflowPulse } from './AirflowPulse';
import { solveAirflow, type ActiveWind } from './AirflowSolve';

/**
 * Quarter-resolution, bounded Eulerian field. Positive Y is down; velocities are
 * world pixels per fixed tick. Pressure is a signed game-potential, not SI pressure.
 */
export class AirflowField extends AirflowGrid {
  readonly devices:WindDevices;
  readonly tracers=new WindTracers();
  readonly transport:WindThermalField;
  // Mechanical A/B control. Sensors, pressure solve and air transport remain live in both runs.
  couplingEnabled = true;
  private windDown=false;
  private readonly impulses: AirflowPulse;
  private readonly bounds: ActiveWind = { x0: 0, x1: 0, y0: 0, y1: 0 };
  constructor(world: GridWorld, dirty?: DirtyChunkManager) {
    super(world, dirty);
    this.devices = new WindDevices(this.width*this.height,world.chunks);
    this.transport = new WindThermalField(this,world);
    this.impulses = new AirflowPulse(this.width * this.height);
  }
  clear() {
    this.vx.fill(0);
    this.vy.fill(0);
    this.vxNext.fill(0);
    this.vyNext.fill(0);
    this.pressure.fill(0);
    this.pressureNext.fill(0);
    this.divergence.fill(0);
    this.curl.fill(0);
    this.pulse.fill(0);
    this.solidMask.fill(0);
    this.heat.fill(0);
    this.windDown=false;
    this.impulses.clear(); this.devices.clear(); this.tracers.clear(); this.transport.clear();
    this.invalid = true;
  }
  velocityX(x: number, y: number): number {
    const i = this.worldIndex(x, y);
    if (i < 0 || this.solidMask[i]) return 0;
    return i % this.width > 0 ? 0.5 * (this.vx[i] + this.vx[i - 1]) : this.vx[i];
  }
  velocityY(x: number, y: number): number {
    const i = this.worldIndex(x, y);
    if (i < 0 || this.solidMask[i]) return 0;
    return i >= this.width ? 0.5 * (this.vy[i] + this.vy[i - this.width]) : this.vy[i];
  }
  get labWindActive() { return this.devices.fans>0 || this.windDown; }
  get surfaceWindActive() { return this.couplingEnabled && (this.labWindActive || this.impulses.hasBlast); }
  drivesSurface(x: number, y: number) {
    return this.couplingEnabled && (this.labWindActive || this.impulses.hasBlast && this.blastAt(x, y));
  }
  /** L2 continuity defect in solver cells: one coarse cell per face difference.
   * Measured on demand. Pulse fronts add compressible momentum after projection. */
  normalizedDivergence() {
    const {vx:u,vy:v,width:w,solidMask:wall}=this;
    let residual=0, speed=0;
    for(let y=1;y<this.height-1;y++) for(let x=1,i=y*w+1;x<w-1;x++,i++) {
      if(wall[i]) continue;
      const source=this.devices.fans ? this.devices.volume[i] : 0;
      const defect=u[i]-u[i-1]+v[i]-v[i-w]-source;
      residual+=defect*defect;
      speed+=u[i]*u[i]+v[i]*v[i];
    }
    return Math.sqrt(residual/Math.max(speed,1e-12));
  }
  private finishWindDown() {
    if(!this.windDown) return;
    this.windDown=false;
    this.vx.fill(0);this.vy.fill(0);this.curl.fill(0);
    this.pressure.fill(0);this.pressureNext.fill(0);
    this.vxNext.fill(0);this.vyNext.fill(0);this.divergence.fill(0);
  }
  openAt(x:number,y:number) {
    const i=this.worldIndex(x,y);
    return i>=0 && !this.solidMask[i];
  }
  staticPressureAt(x:number,y:number) {
    const i=this.worldIndex(x,y);
    return i>=0 && !this.solidMask[i]?this.pressure[i]:0;
  }
  vorticityAt(x:number,y:number) {
    if(!this.openAt(x,y)) return 0;
    return (this.velocityY(x+4,y)-this.velocityY(x-4,y)-this.velocityX(x,y+4)+this.velocityX(x,y-4))/8;
  }
  airTemperatureAt(x:number,y:number) { return this.transport.at(x,y); }
  pressureAt(x: number, y: number): number {
    const i = this.worldIndex(x, y);
    return i >= 0 && !this.solidMask[i] ? this.pressure[i] + this.pulse[i] : 0;
  }
  blastAt(x: number, y: number) { return !!this.impulses.blast[this.worldIndex(x,y)]; }
  plumeAt(x: number, y: number) { return this.heat[this.worldIndex(x,y)] > 0.025; }
  impulse(x: number, y: number, radius: number, power: number, explosion = false) {
    const extent = 4 * Math.max(12, Math.min(66, 9 + radius * 2));
    this.world.chunks?.wakeRect(x - extent, y - extent, x + extent, y + extent);
    this.impulses.add(x, y, radius, power, explosion);
  }
  /** Local momentum from a jet or moving spell; the shear rolls up in the vorticity pass. */
  wake(x: number, y: number, u: number, v: number) {
    const i = this.worldIndex(x, y),
      w = this.width;
    if (i < w || this.solidMask[i] || i >= this.vx.length - w) return;
    if (i % w === 0 || i % w === w - 1) return;
    this.world.chunks?.wakePixel(x, y);
    if (!this.solidMask[i + 1]) this.vx[i] = Math.max(-12, Math.min(12, this.vx[i] + u));
    if (!this.solidMask[i + w]) this.vy[i] = Math.max(-12, Math.min(12, this.vy[i] + v));
  }
  /** Bounds are inclusive world pixels. Only the expanded camera window exists in a large dungeon. */
  step(
    left = 0,
    top = 0,
    right = this.world.width - 1,
    bottom = this.world.height - 1,
    thermal?: Rects, input?: Rects,
  ) {
    this.prepare(left, top, right, bottom, thermal, input);
    const w = this.width,
      h = this.height,
      u = this.vx,
      v = this.vy,
      hot = this.heat;
    let x0 = w,
      y0 = h,
      x1 = -1,
      y1 = -1;
    const chunks = this.world.chunks;
    const fans=this.devices.fans>0;
    if(fans) { this.devices.apply(this); this.windDown=true; }
    this.tracers.step(this);
    if (chunks && !chunks.activeChunks) {
      if(!fans) this.finishWindDown();
      this.impulses.step(this);
      return;
    }
    const partialSleep = chunks && chunks.activeChunks < chunks.awakeTimer.length;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1, i = y * w + 1; x < w - 1; x++, i++) {
        const px = this.originX + x * 4, py = this.originY + y * 4;
        if (partialSleep && (x === 1 || !(px & 63)) && !chunks.isAwake(px, py)) {
          const skip = (63 - (px & 63)) >> 2;
          x += skip;
          i += skip;
          continue;
        }
        if (hot[i] && !this.solidMask[i - w]) v[i - w] = Math.max(-10, v[i - w] - hot[i]);
        const wind=Math.abs(u[i])+Math.abs(v[i]);
        if ((fans && this.devices.volume[i]) || hot[i] || wind > 0.025 || this.pulse[i] > 0.04) {
          // Three pressure-grid sites of stencil halo, not a 64px macro halo around a bounding box.
          chunks?.wakeFootprint(px-12, py-12, px+15, py+15);
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        } else {
          u[i] = v[i] = this.pulse[i] = this.pressure[i] = this.pressureNext[i] = 0;
        }
      }
    }
    if (x1 >= x0) {
      const b = this.bounds;
      b.x0 = Math.max(1, x0 - 3);
      b.x1 = Math.min(w - 2, x1 + 3);
      b.y0 = Math.max(1, y0 - 3);
      b.y1 = Math.min(h - 2, y1 + 3);
      solveAirflow(this,b,fans?this.devices.volume:undefined,this.windDown&&!fans);
    } else if(!fans) this.finishWindDown();
    this.impulses.step(this);
  }
}
