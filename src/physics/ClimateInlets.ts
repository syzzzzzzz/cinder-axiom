import type { GridWorld } from '../core/GridWorld';
import { AIR, GAS, phase, SOLID, SPARK } from '../core/materials';
import type { AirflowField } from './AirflowField';

interface Compartment {
  x:number; y:number; width:number; height:number; o2:number;
  seen:Uint8Array; queue:Int32Array; cols:number; rows:number; x0:number; y0:number; open:boolean;
}
/** A camera-window edge is not a fresh-air supply when the camera has cropped a sealed room. */
export class ClimateInlets {
  private readonly rooms:Compartment[] = [];
  private readonly region:Uint8Array;
  private tick = 0;
  private jetTicks = 0;
  private jetX = 0; private jetY = 0; private jetDX = 0; private jetDY = 0;
  constructor(private w:GridWorld,private g:AirflowField,private oxygen:Float32Array,private stride:number) {
    this.region = new Uint8Array(oxygen.length);
  }
  clear() { this.rooms.length = this.jetTicks = this.tick = 0; this.region.fill(0); }
  add(x:number,y:number,width:number,height:number,o2:number) {
    if (!(width>0 && height>0) || this.rooms.length>=254) return;
    const x0=Math.max(0,(x>>2)-4),y0=Math.max(0,(y>>2)-4);
    const cols=Math.min(this.stride,Math.ceil((x+width)/4)+4)-x0;
    const rows=Math.min(Math.ceil(this.w.height/4),Math.ceil((y+height)/4)+4)-y0;
    if (cols<=0 || rows<=0) return;
    const r={x,y,width,height,o2:Math.min(1,Math.max(0,o2)),cols,rows,x0,y0,open:false,
      seen:new Uint8Array(cols*rows),queue:new Int32Array(cols*rows)};
    this.rooms.push(r);
    this.seed(r,this.rooms.length);
  }
  private seed(r:Compartment,id:number) {
    const w=this.w;
    for (let cy=Math.max(0,r.y>>2);cy<Math.ceil((r.y+r.height)/4)&&cy*4<w.height;cy++)
      for (let cx=Math.max(0,r.x>>2);cx<Math.ceil((r.x+r.width)/4)&&cx<this.stride;cx++) {
        const k=cy*this.stride+cx,m=w.mat[Math.min(w.height-1,cy*4+2)*w.width+Math.min(w.width-1,cx*4+2)];
        this.region[k]=id;
        if (m===AIR || phase[m]===GAS) this.oxygen[k]=r.o2;
      }
  }
  reseed() { for(let k=0;k<this.rooms.length;k++) this.seed(this.rooms[k],k+1); }
  isolated(k:number) {
    const id=this.region[k];
    return id>0 && !this.rooms[id-1].open;
  }
  private air(x:number,y:number) {
    const w=this.w;
    let blocks=0;
    for(let b=y*4;b<y*4+4 && b<w.height;b++) for(let a=x*4;a<x*4+4 && a<w.width;a++) {
      const m=w.mat[b*w.width+a];
      if(m!==AIR && m!==SPARK && phase[m]===SOLID && ++blocks>=4) return false;
    }
    return true;
  }
  private connected(r:Compartment) {
    const {seen,queue,cols,rows,x0,y0}=r;
    const cx=Math.floor((r.x+r.width/2)/4)-x0,cy=Math.floor((r.y+r.height/2)/4)-y0;
    if(!this.air(x0+cx,y0+cy)) return false;
    seen.fill(0);queue[0]=cy*cols+cx;seen[queue[0]]=1;
    for(let head=0,tail=1;head<tail;head++) {
      const k=queue[head],x=k%cols,y=Math.floor(k/cols);
      if(!x||!y||x===cols-1||y===rows-1) return true;
      for(let d=0;d<4;d++) {
        const j=k+(d===0?-1:d===1?1:d===2?-cols:cols);
        if(seen[j]) continue;
        seen[j]=1;
        if(this.air(x0+j%cols,y0+Math.floor(j/cols))) queue[tail++]=j;
      }
    }
    return false;
  }
  vent(x:number,y:number,dx:number,dy:number) {
    const length=Math.hypot(dx,dy);
    if(!length) return;
    this.jetX=x;this.jetY=y;this.jetDX=dx/length;this.jetDY=dy/length;this.jetTicks=40;this.tick=0;
  }
  step() {
    if(this.tick++%12===0) for(const r of this.rooms) r.open=this.connected(r);
    if(!this.jetTicks) return;
    const {jetX:x,jetY:y,jetDX:dx,jetDY:dy,g}=this;
    const q=this.jetTicks--/40;
    for(let d=-8;d<=20;d+=4) g.wake(x+d*dx,y+d*dy,3.2*q*dx,3.2*q*dy);
  }
}
