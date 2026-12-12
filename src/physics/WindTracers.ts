import type { AirflowField } from './AirflowField';

/** Neutrally buoyant optical dye parcels, chemically passive. Coordinates are world pixels. */
export class WindTracers {
  readonly x=new Float32Array(512);
  readonly y=new Float32Array(512);
  readonly life=new Uint8Array(512);
  active=0;
  private cursor=0;
  private tick=0;
  clear() { this.life.fill(0);this.active=this.cursor=this.tick=0; }
  step(g:AirflowField) {
    if (!this.active && !g.devices.active) return;
    this.tick++;
    const d=g.devices;
    if (!(this.tick%3)) for(let s=0;s<d.kind.length;s++) if(d.kind[s]===3) {
      for(let a=-2;a<=2;a++) {
        const x=d.x[s]-a*4*d.dy[s], y=d.y[s]+a*4*d.dx[s];
        if(!g.openAt(x,y)) continue;
        const j=this.cursor++%this.x.length;
        if(!this.life[j]) this.active++;
        this.x[j]=x;this.y[j]=y;this.life[j]=240;
      }
    }
    for(let j=0;j<this.x.length && this.active;j++) if(this.life[j]) {
      let x=this.x[j],y=this.y[j];
      const u=g.velocityX(x,y),v=g.velocityY(x,y),n=Math.max(1,Math.ceil(Math.max(Math.abs(u),Math.abs(v))));
      for(let l=0;l<n;l++) {
        const nx=x+u/n,ny=y+v/n;
        if(g.openAt(nx,y)) x=nx;
        if(g.openAt(x,ny)) y=ny;
      }
      this.x[j]=x;this.y[j]=y;
      if (!--this.life[j]) this.active--;
    }
  }
}
