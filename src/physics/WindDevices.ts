import type { AirflowGrid } from './AirflowGrid';
import type { ChunkGrid } from '../core/ChunkGrid';

export type WindKind = 'blower'|'suction'|'rake';
export type WindThermal = 'ambient'|'hot'|'cold';
const COUNT = 16;
const validSlot = (i:number) => Number.isInteger(i) && i >= 0 && i < COUNT;
const clamp = (v:number, lo:number, hi:number) => Math.max(lo, Math.min(hi,v));

/** A finite aperture exchanges volume with an external plenum. No downstream velocity or pressure is painted. */
export class WindDevices {
  readonly kind = new Uint8Array(COUNT);
  readonly x = new Float32Array(COUNT);
  readonly y = new Float32Array(COUNT);
  readonly dx = new Float32Array(COUNT);
  readonly dy = new Float32Array(COUNT);
  readonly power = new Uint8Array(COUNT);
  readonly temperature = new Float32Array(COUNT);
  active = 0;
  fans = 0;
  thermalPorts=0;
  readonly volume:Float32Array;
  constructor(length:number,private chunks?:ChunkGrid) { this.volume = new Float32Array(length); }
  has(slot:number) { return validSlot(slot) && this.kind[slot] !== 0; }
  remove(slot:number) {
    if (!this.has(slot)) return;
    if(this.kind[slot]<3 && this.temperature[slot]!==20) this.thermalPorts--;
    if (this.kind[slot] < 3) this.fans--;
    if (!this.fans) this.volume.fill(0);
    this.kind[slot]=0; this.active--;
  }
  clear() { this.kind.fill(0); this.volume.fill(0); this.active=this.fans=this.thermalPorts=0; }
  set(slot:number,kind:WindKind,x:number,y:number,angleRad:number,power:1|2|3,thermal:WindThermal) {
    if (!validSlot(slot)||!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(angleRad)) return false;
    this.remove(slot); this.active++;
    this.kind[slot]=kind==='blower'?1:kind==='suction'?2:3;
    if (this.kind[slot]<3) this.fans++;
    this.x[slot]=x;this.y[slot]=y;this.dx[slot]=Math.cos(angleRad);this.dy[slot]=Math.sin(angleRad);
    this.power[slot]=power; this.temperature[slot]=thermal==='hot'?240:thermal==='cold'?-80:20;
    if(kind!=='rake' && thermal!=='ambient') this.thermalPorts++;
    this.chunks?.wakePixel(x,y);
    return true;
  }
  apply(g:AirflowGrid) {
    this.volume.fill(0);
    for (let s=0;s<COUNT;s++) {
      const kind=this.kind[s];
      if (!kind || kind===3) continue;
      const dx=this.dx[s], dy=this.dy[s], q=this.power[s]**1.5*(kind===1?1:-1);
      for (let a=-2;a<=2;a++) {
        const px=this.x[s]-dy*a*4, py=this.y[s]+dx*a*4;
        const x=Math.floor((px-g.originX)/4),y=Math.floor((py-g.originY)/4);
        if (x<=0||y<=0||x>=g.width-1||y>=g.height-1) continue;
        const i=x+y*g.width;
        if (g.solidMask[i]) continue;
        const flux=q*(1-.15*Math.abs(a));
        this.chunks?.wakeFootprint(px-6,py-6,px+6,py+6);
        this.volume[i]+=flux;
        // Normal momentum on the aperture faces directs the blower jet; pressure supplies entrainment.
        const ux=dx*flux*.35,uy=dy*flux*.35;
        if(!g.solidMask[i+1]) g.vx[i]=clamp(g.vx[i]+ux,-12,12);
        if(!g.solidMask[i+g.width]) g.vy[i]=clamp(g.vy[i]+uy,-12,12);
      }
    }
  }
}
