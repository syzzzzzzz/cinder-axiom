import { delayedFlash } from './RigPhysics';
import * as M from '../core/materials';
import type { SimulationEngine } from '../core/SimulationEngine';
import { elementImpact } from './ElementSpells';
import { ROLE_MODS, type Modifier } from './WandCatalog';
export type RoleTicket = { id:Modifier; spent:boolean };
export class ArchetypeSpells {
  private fuses:{sim:SimulationEngine;world:object;x:number;y:number;left:number;rig?:boolean}[]=[];
  exportFuses(){return this.fuses.map(({x,y,left,rig})=>({x,y,left,rig}));}
  scheduleValve(sim:SimulationEngine,x:number,y:number){
    this.fuses.push({sim,world:sim.world,x,y,left:5,rig:true});
  }
  importFuses(fuses:ReturnType<ArchetypeSpells['exportFuses']>,sim?:SimulationEngine){
    if(!sim&&fuses.length)throw Error('Pending fuse requires a simulation');
    this.fuses=sim?fuses.map(f=>({...f,sim,world:sim.world})):[];
  }
  reset() { this.fuses=[]; }
  ticket(m:Modifier):RoleTicket|undefined {
    return ROLE_MODS.some(v=>v===m) ? {id:m,spent:false} : undefined;
  }
  impact(s:SimulationEngine,t:RoleTicket|undefined,x:number,y:number,dx:number,dy:number) {
    if (!t || t.spent) return;
    t.spent=true;
    if (t.id==='TIMED_SPARK') { this.fuses.push({sim:s,world:s.world,x,y,left:30}); return; }
    if (t.id==='ETHER_PRIMER') { elementImpact(s,'ETHER_BOMB',x,y,dx,dy); return; }
    const count=t.id==='POWDER_PACK'?7:5, w=s.world;
    for(let k=0;k<count;k++) {
      const a=Math.floor(x+k-Math.floor(count/2)), b=Math.floor(y-1);
      if (a<0||b<0||a>=w.width||b>=w.height||w.mat[b*w.width+a]!==M.AIR) continue;
      if (t.id==='POWDER_PACK') s.brush(a,b,0,M.GUNPOWDER);
      else if(t.id==='SHARD_IMPACT') {
        s.brush(a,b,0,M.CRYSTAL); s.particles.lift(b*w.width+a,k-2,-1.6-Math.abs(k-2)*0.3);
      }
    }
  }
  step() {
    for(let i=this.fuses.length-1;i>=0;i--) {
      const f=this.fuses[i], s=f.sim;
      if(s.world!==f.world) { this.fuses.splice(i,1); continue; }
      if(--f.left>0)continue;
      if (f.rig) {
        delayedFlash(s,f.x,f.y);
        this.fuses.splice(i,1);
        continue;
      }
      for(let d=-2;d<=2;d++) {
        s.particles.spark(f.x,f.y,d*0.6,-1.5,12);
        if(s.world.mat[(f.y-1)*s.world.width+f.x+d]===M.AIR) s.brush(f.x+d,f.y-1,0,M.SPARK);
      }
      this.fuses.splice(i,1);
    }
  }
}
