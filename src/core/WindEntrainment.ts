import type { SimulationEngine } from './SimulationEngine';
import { AIR, density, MOVED, properties, mobilePhase, POWDER, LIQUID } from './materials';
import { gasSpace } from './DensityMotion';

const clamp=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,v));
function hash(i:number,t:number) {
  const h=Math.imul(i+31,0x45d9f3b)^Math.imul(t,0x27d4eb2d);
  return ((h^(h>>>16))>>>0)/4294967296;
}
/** Recent actual displacements follow the packet through swaps. Lanes exist only after use in a wind experiment. */
export class WindEntrainment {
  private vx?:Int8Array; private vy?:Int8Array; private age?:Uint32Array;
  wakeSurfaces(sim:SimulationEngine) {
    if (!sim.airflow.couplingEnabled) return;
    const g=sim.airflow,w=sim.world,t=sim.ticks;
    for(let cy=1;cy<g.height-1;cy++) for(let cx=1,i=cy*g.width+1;cx<g.width-1;cx++,i++) {
      if(Math.abs(g.vx[i])+Math.abs(g.vy[i])+Math.abs(g.vx[i-1])+Math.abs(g.vy[i-g.width])<.6) continue;
      const x=g.originX+cx*4+((i+t)&3),y=g.originY+cy*4+(((i>>3)+t)&3), j=y*w.width+x;
      if(x<1||y<1||x+1>=w.width||y>=w.height) continue;
      if(!g.drivesSurface(x,y)) continue;
      const p=mobilePhase[w.mat[j]];
      if((p===POWDER||p===LIQUID) && (gasSpace[w.mat[j-1]]||gasSpace[w.mat[j+1]]||gasSpace[w.mat[j-w.width]]))
        sim.dirty.touch(x,y);
    }
  }
  note(sim:SimulationEngine,a:number,b:number,dx:number,dy:number) {
    if(!this.vx || !this.vy || !this.age) return;
    this.vx[a]=this.vx[b];this.vy[a]=this.vy[b];this.age[a]=this.age[b];
    this.vx[b]=dx;this.vy[b]=dy;this.age[b]=sim.ticks;
  }
  step(sim:SimulationEngine,x:number,y:number,i:number) {
    if (!sim.airflow.couplingEnabled) return false;
    const w=sim.world, m=w.mat[i], f=sim.airflow,W=w.width;
    const u=f.velocityX(x,y),v=f.velocityY(x,y);
    if(Math.abs(u)+Math.abs(v)<.18 || !y || x===0 || x===W-1) return false;
    const above=gasSpace[w.mat[i-W]],side=gasSpace[w.mat[i-1]]||gasSpace[w.mat[i+1]];
    if(!above && !side) return false;
    if(!this.age || !this.vx || !this.vy) {
      this.age=new Uint32Array(w.size);this.vx=new Int8Array(w.size);this.vy=new Int8Array(w.size);
    }
    const recent=this.age[i]>0 && this.age[i]+1>=sim.ticks;
    const rx=u-(recent?this.vx[i]:0),ry=v-(recent?this.vy[i]:0),speed=Math.hypot(rx,ry);
    const drag=.22*speed/(Math.max(.04,density[m])*(1+.16*properties[m].viscosity));
    // Free-surface shear ejects droplets/grains only into available gas; gravity competes with drag.
    const ax=drag*rx, ay=drag*(ry-(above?Math.abs(rx)*.22:0))+.35;
    const dx=clamp(Math.trunc(ax+Math.sign(ax)*hash(i,sim.ticks)), -4,4);
    const dy=clamp(Math.trunc(ay+Math.sign(ay)*hash(i+1,sim.ticks)), -4,4);
    // A surface sheet has no lateral vacancy. Lift through the open top before sliding
    // downwind; never let a diagonal shortcut clip a ledge or a neighboring crest.
    if(above && mobilePhase[m]===LIQUID && dx && ay<0 && !gasSpace[w.mat[i+Math.sign(dx)]]) {
      const up=i-W;
      if(w.mat[up]===AIR && hash(i+2,sim.ticks)<Math.min(.45,-ay)) {
        let tx=x;
        for(let k=0;k<Math.abs(dx);k++) {
          const nx=tx+Math.sign(dx);
          if(nx<0 || nx>=W || w.mat[(y-1)*W+nx]!==AIR) break;
          tx=nx;
        }
        if(tx!==x) {
          sim.move(x,y,i,tx,y-1,(y-1)*W+tx);
          return true;
        }
      }
    }
    if(!dx && !dy) return false;
    let px=x,py=y;
    const n=Math.max(Math.abs(dx),Math.abs(dy));
    for(let j=1;j<=n;j++) {
      const nx=x+Math.round(dx*j/n), ny=y+Math.round(dy*j/n);
      if(nx<0||ny<0||nx>=W||ny>=w.height) break;
      if(nx===px && ny===py) continue;
      if(!gasSpace[w.mat[ny*W+nx]]) break;
      if(mobilePhase[m]!==LIQUID && (sim.grainBlocked(x,y,nx,ny) || (nx!==px && ny!==py &&
        (sim.grainBlocked(x,y,nx,py) || sim.grainBlocked(x,y,px,ny)))))break;
      if(nx!==px && ny!==py && (!gasSpace[w.mat[py*W+nx]] || !gasSpace[w.mat[ny*W+px]])) break;
      if(w.mat[ny*W+nx]!==AIR && (w.flags[ny*W+nx]&MOVED)) break;
      px=nx;py=ny;
    }
    if(px===x && py===y) return false;
    sim.move(x,y,i,px,py,py*W+px);return true;
  }
}
