import { bestKeyLanding } from './KeyLanding';
import { AIR, SOLID, POWDER, phase } from '../../core/materials';
import type { DungeonLab } from '../DungeonLab';
import type { TowerLayout } from '../TowerGen';
import { hash } from '../RewardDealer';
import { makeEvent,type EventId,type FieldSite } from './RandomEventRegistry';

type Point={x:number;y:number};
type Kind=NonNullable<FieldSite['stop']>;
const dist=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);
const dup=(a:Point|undefined,b:Point|undefined)=>!!a&&!!b&&a.x===b.x&&a.y===b.y;
const foot=(p:Point)=>({x:p.x,y:p.y+7});
const ids:Record<TowerLayout['biomeId'],EventId[]>={
  MINES:['crystal_resonator','silt_press','vent_kite','thermal_altar','cinder_sieve'],
  FOUNDRY:['quench_sampler','vent_kite','cinder_sieve','thermal_altar','crystal_resonator','condensate_sampler'],
  FLOODED:['vent_kite','condensate_sampler','unpowered_drone','crystal_resonator','silt_press'],
  CORROSIVE:['silt_press','vent_kite','condensate_sampler','crystal_resonator','thermal_altar'],
  CRYSTAL_HALL:['crystal_resonator','vent_kite','prism_beam_lock','quench_sampler','thermal_altar'],
  FROZEN_VAULT:['quench_sampler','crystal_resonator','condensate_sampler','vent_kite','thermal_altar'],
};
const flush=new Set<EventId>(['thermal_altar','prism_beam_lock','unpowered_drone']);

// On a long, narrow seed there may be no remote regional pocket. Never invent one: a real loop
// already has an outbound and a return segment, and normal optional stations can hang by a landing.
export function furnishSparseRoute(d:DungeonLab,t:TowerLayout,poses:readonly Point[],blocked:Point[],
  reserved:readonly Point[]=[]){
  const h=d.run.expedition,road=t.journey??[],loops=t.journeyBranches??[];
  if(!t.grammar||t.depth>3||t.cathedral||t.arena||t.native)return;
  if(!road.length||!poses.length||h.events.filter(q=>q.field).length>=4)return;
  const w=d.sim.world,all=[...blocked,...h.storySites,...h.events,...t.biomeDevices??[]];
  if(t.riggingStation)all.push(t.riggingStation);
  if(t.escapeTrail)all.push(t.escapeTrail.portal);
  const n=t.regionalJourneys?.length??0,seed=d.run.seed+':sparse:'+t.depth;
  const hard=(x:number,y:number)=>{const m=w.mat[y*w.width+x];return m!==AIR&&(phase[m]===SOLID||phase[m]===POWDER);};
  const valid=(p:Point)=>{
    if(p.x<8||p.y<20||p.x>w.width-8||p.y>w.height-8||dist(p,t.spawn)<150||dist(p,t.exit)<50)return false;
    for(let y=p.y-12;y<p.y;y++)for(let x=p.x-3;x<p.x+3;x++)if(hard(x,y))return false;
    return all.every(a=>dist(a,p)>=31)&&h.events.every(q=>dist(q,p)>60);
  };
  const proven=(p:Point)=>poses.some(a=>dup(a,p));
  const approach=(p:Point,a:Point)=>{
    if(p.y!==a.y||Math.abs(p.x-a.x)>36)return false;
    for(let x=Math.min(p.x,a.x);x<=Math.max(p.x,a.x);x++){
      if(!hard(x,p.y))return false;
      for(let y=p.y-12;y<p.y;y++)if(hard(x,y))return false;
    }return true;
  };
  const put=(p:Point,kind:Kind,id:EventId,area=n+2)=>{
    const q=makeEvent(id,p.x,p.y,hash(seed+':'+id));
    q.field={area,stop:kind,approach:{...p},...(!flush.has(id)&&{assay:true as const})};
    h.events.push(q);all.push(p);return q;
  };
  const fresh=()=>ids[t.biomeId].find(id=>!h.events.some(v=>v.id===id));
  const place=(points:Point[],kind:Kind,area?:number,preferred?:EventId)=>{
    const id=preferred&&!h.events.some(v=>v.id===preferred)?preferred:fresh();
    const p=points.find(p=>valid(p)&&proven(p));if(p&&id)return put(p,kind,id,area);
  };
  const ordinary=(p:Point)=>{
    const i=t.chests.findIndex(q=>dup(p,q));
    return i>=0&&!reserved.some(q=>dup(p,q))&&!dup(p,t.coreCache)&&
      !dup(p,t.escapeTrail?.reward)&&!dup(p,t.exit);
  };
  const esc=t.escapeTrail;
  if(esc?.path.length){
    const path=esc.path,target=path[Math.floor(path.length*.66)];
    // The descent is real but one-way: offer a field experiment, never a key, cost or portal lock.
    const middle=path.slice(Math.floor(path.length*.40),Math.ceil(path.length*.88))
      .filter(p=>dist(p,esc.portal)>55&&road.every(v=>dist(v,p)>60)).sort((a,b)=>dist(a,target)-dist(b,target));
    if(!h.events.some(q=>q.field&&middle.some(p=>dist(p,q)<30)))place(middle,'escape',n+1,'vent_kite');
  }
  for(const [i,b] of loops.entries()){
    const pivot=b.path.findIndex(p=>dup(p,b.cache));if(pivot<=0||pivot>=b.path.length-1)continue;
    const outbound=b.path.slice(1,pivot+1),back=b.path.slice(pivot+1,-1);
    if(!h.events.some(q=>q.id==='gallery_key')){
      const target=b.reward&&ordinary(b.reward)&&poses.some(p=>dist(p,foot(b.reward!))<12)?b.reward:undefined;
      const shelf=outbound.slice().reverse().find(p=>proven(p)&&valid(p)&&
        !road.some(v=>dist(v,p)<45)&&t.chests.every(v=>dist(p,v)>42));
      const dest=target??(shelf&&{x:shelf.x,y:shelf.y-7});
      if(dest){
        // The key must be obtainably BEFORE the detour even if this loop rejoins a lower one-way ledge.
        const before=road.slice(1,b.start+1);
        const nearby=poses.filter(p=>valid(p)&&dist(p,dest)>165&&before.some(a=>dup(a,p)||approach(p,a)));
        const source=bestKeyLanding(w,nearby,p=>dist(p,t.riggingStation??t.spawn));
        if(source){
          if(!target){t.chests.push(dest);all.push(dest);}
          const q=put(source,'approach','gallery_key');q.field!.key='latched';q.field!.lock={...dest};
        }
      }
    }
    place(outbound.slice().reverse(),'loop-out',n+3+i);place(back,'loop-back',n+3+i);
  }
  const spots=[...road,...loops.flatMap(b=>b.path)],land=t.landmark;
  const focus:([Point,Kind])[]=[];
  if(land)focus.push([{x:land.x+land.width*.5,y:land.y+land.height*.7},'landmark']);
  if(t.riggingStation)focus.push([t.riggingStation,'workshop']);
  for(const f of [.68,.32,.78,.48])focus.push([road[Math.floor((road.length-1)*f)],'rest-stop']);
  for(const [target,kind] of focus){
    if(h.events.filter(q=>q.field&&q.field.stop!=='escape').length>=5)break;
    const pool=poses.filter(p=>dist(p,target)<175&&valid(p)&&spots.some(v=>dup(v,p)||approach(p,v)))
      .sort((a,b)=>dist(a,target)-dist(b,target));
    place(pool,kind);
  }
}
