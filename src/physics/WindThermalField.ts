import type { GridWorld } from '../core/GridWorld';
import type { ThermalEngine } from '../core/ThermalEngine';
import { AIR, heatCapacity } from '../core/materials';
import type { AirflowField } from './AirflowField';

/** Sensible enthalpy anomaly on the same MAC mesh, flux-limited upwind transport. Not the buoyancy source. */
export class WindThermalField {
  private t:Float32Array;
  private q:Float32Array;
  private ox=0;private oy=0;private residual=false;
  constructor(private g:AirflowField,private w:GridWorld) {
    this.t=new Float32Array(g.width*g.height);this.q=new Float32Array(this.t.length);
  }
  private ambient(y:number) { return this.w.depthGradient?.temperature[Math.max(0,Math.min(this.w.height-1,y|0))]??20; }
  at(x:number,y:number) {
    const g=this.g, cx=Math.floor((x-g.originX)/4), cy=Math.floor((y-g.originY)/4);
    return this.ambient(y)+(cx<0||cy<0||cx>=g.width||cy>=g.height?0:this.t[cx+cy*g.width]);
  }
  clear() { this.t.fill(0);this.q.fill(0);this.residual=false; }
  step(engine:ThermalEngine,tick:number) {
    const g=this.g, d=g.devices, w=this.w, cols=g.width, rows=g.height;
    if(!this.residual && (!d.fans || (!d.thermalPorts&&!engine.updatedCells&&!engine.active.count))) return;
    if(this.ox!==g.originX||this.oy!==g.originY) { this.clear();this.ox=g.originX;this.oy=g.originY; }
    const t=this.t,q=this.q, airCapacity=16*heatCapacity[AIR];
    for(let s=0;s<d.kind.length;s++) {
      const suction=d.kind[s]===2;
      if(d.kind[s]!==1 && !(suction && d.temperature[s]!==20)) continue;
      for(let a=-2;a<=2;a++) {
        const px=d.x[s]-4*a*d.dy[s], py=d.y[s]+4*a*d.dx[s];
        const x=Math.floor((px-g.originX)/4),y=Math.floor((py-g.originY)/4);
        if(x<1||y<1||x>=cols-1||y>=rows-1) continue;
        const i=y*cols+x;
        if(g.solidMask[i]) continue;
        const anomaly=d.temperature[s]===20?0:d.temperature[s]-this.ambient(py);
        const conductance=Math.min(.9,.25*d.power[s]);
        t[i]+=(anomaly-t[i])*conductance;
        // A conditioned exhaust grille exchanges heat with incoming air on its room-facing lip.
        // It supplies no volume/momentum. An unconditioned exhaust only removes exiting enthalpy.
        if(!suction) continue;
        const j=Math.abs(d.dx[s])>=Math.abs(d.dy[s])?i+Math.sign(d.dx[s]):i+cols*Math.sign(d.dy[s]);
        if(!g.solidMask[j]) t[j]+=(anomaly-t[j])*.4*conductance;
      }
    }
    // Four CFL-limited substeps. Transport only between adjacent open faces, not across a backtraced wall.
    for(let k=0;k<4;k++) {
      q.fill(0);
      for(let y=1;y<rows-1;y++) for(let x=1,i=y*cols+1;x<cols-1;x++,i++) {
        if(g.solidMask[i]) continue;
        const ex=Math.max(0,g.vx[i]),wx=Math.max(0,-g.vx[i-1]);
        const sy=Math.max(0,g.vy[i]),ny=Math.max(0,-g.vy[i-cols]);
        const room=t[i]/Math.max(16,ex+wx+sy+ny);
        if(!room) continue;
        if(ex&&!g.solidMask[i+1]) {const e=ex*room;q[i+1]+=e;q[i]-=e;}
        if(wx&&!g.solidMask[i-1]) {const e=wx*room;q[i-1]+=e;q[i]-=e;}
        if(sy&&!g.solidMask[i+cols]) {const e=sy*room;q[i+cols]+=e;q[i]-=e;}
        if(ny&&!g.solidMask[i-cols]) {const e=ny*room;q[i-cols]+=e;q[i]-=e;}
      }
      for(let y=1;y<rows-1;y++) for(let i=y*cols+1,end=y*cols+cols-1;i<end;i++) t[i]+=q[i];
    }
    let active=false;
    for(let y=1;y<rows-1;y++) for(let x=1,i=y*cols+1;x<cols-1;x++,i++) {
      if(g.solidMask[i]) { t[i]=0;continue; }
      const px=g.originX+x*4,py=g.originY+y*4;
      const speed=Math.abs(g.vx[i])+Math.abs(g.vy[i])+Math.abs(g.vx[i-1])+Math.abs(g.vy[i-cols]);
      // Rotate surface probes over the cell and its four immediate neighbour faces.
      const side=(tick+i)%5, off=(tick+(i>>2))&3;
      const xx=px+(side===1?-1:side===2?4:off), yy=py+(side===3?-1:side===4?4:(tick>>2)&3);
      if(speed>.08 && xx>=0&&yy>=0&&xx<w.width&&yy<w.height) {
        const j=yy*w.width+xx,m=w.mat[j];
        if(m!==AIR) {
          const grad=this.ambient(yy)+t[i]-w.temp[j]-w.tempFraction[j];
          const cap=heatCapacity[m], e=grad*Math.min(.3,.02+.022*speed)*Math.min(cap,airCapacity);
          if(Math.abs(e)>.02) t[i]-=engine.exchangeEnergy(xx,yy,e)/airCapacity;
        }
      }
      const sink=d.fans?Math.min(.85,Math.max(0,-d.volume[i])*.18):0;
      t[i]*=.996*(1-sink);
      if(Math.abs(t[i])<.04) t[i]=0; else active=true;
    }
    this.residual=active;
  }
}
