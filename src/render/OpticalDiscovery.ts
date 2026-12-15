import type { SimulationEngine } from '../core/SimulationEngine';
import * as M from '../core/materials';
import { emitDiscovery } from '../progression/DiscoverySignals';

type Track = { initial: number; last: number; fromLight: number; mat: number; tick: number };
const histories = new WeakMap<Uint8Array, Map<number,Track>>();
/** Called only after an accepted, curvature-labelled forward photon map delivers real energy to this cell. */
export function measureHeating(s:SimulationEngine, i:number, before:number, added:number) {
  if(added<=0) return;
  const w=s.world,m=w.mat[i],now=w.temp[i]+w.tempFraction[i];
  let cache=histories.get(w.mat);
  if(!cache){cache=new Map();histories.set(w.mat,cache);}
  let t=cache.get(i);
  if(!t || t.mat!==m || s.ticks<t.tick || s.ticks-t.tick>90 || before>t.last+0.5) {
    t={initial:before,last:before,fromLight:0,mat:m,tick:s.ticks};
    if(cache.size>2048) cache.clear();
    cache.set(i,t);
  }
  t.last=now;t.tick=s.ticks;t.fromLight+=added/M.heatCapacity[m];
  const rise=Math.min(t.fromLight,now-t.initial);
  if(rise>=80) emitDiscovery(w,'L03',i%w.width,Math.floor(i/w.width));
  if(m!==M.GUNPOWDER && m!==M.OIL && m!==M.ETHER) return;
  if(t.initial>30 || before>=M.autoIgnitionTemp[m] || now<M.autoIgnitionTemp[m] ||
    rise+0.5<M.autoIgnitionTemp[m]-t.initial || (w.flags[i]&M.BURNING)) return;
  // Spark/fire contacts and hot neighbours are alternative explanations; do not credit these as pure focus.
  const x=i%w.width,y=Math.floor(i/w.width);
  for(let b=Math.max(0,y-2);b<=Math.min(w.height-1,y+2);b++)
    for(let a=Math.max(0,x-2);a<=Math.min(w.width-1,x+2);a++) {
      const k=b*w.width+a;
      if(k!==i && (w.mat[k]===M.FIRE || w.mat[k]===M.SPARK || w.mat[k]===M.LAVA ||
        (w.flags[k]&(M.BURNING|M.ELECTRIC)))) return;
    }
  s.chemistry.ignite(i);
  if(w.flags[i]&M.BURNING) emitDiscovery(w,'L04',x,y);
}
