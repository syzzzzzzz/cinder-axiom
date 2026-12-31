import { bestKeyLanding } from './KeyLanding';
import type { DungeonLab } from '../DungeonLab';
import type { TowerLayout } from '../TowerGen';
import type { BiomeId } from '../Biomes';
import { hash } from '../RewardDealer';
import { makeEvent, type DrawId, type EventSite, type FieldId } from './RandomEventRegistry';
import { assays } from './RegionalSamples';
import { AIR, SOLID, phase } from '../../core/materials';

type Point={x:number;y:number};
type Region=NonNullable<TowerLayout['regionalJourneys']>[number];
type Find=(near:Point[],blocked:Point[])=>(Point&{approach?:Point})|undefined;
const dist=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);
const profiles:Record<BiomeId,{fixtures:DrawId[];assays:FieldId[]}>={
  MINES:{fixtures:['trapped_miner','resonance_bell_shrine','counterweight_bridge','unpowered_drone'],
    assays:['silt_press','vent_kite']},
  FLOODED:{fixtures:['hydrostatic_scale','steam_turbine_cache','counterweight_bridge','electrolysis_fountain'],
    assays:['condensate_sampler','vent_kite']},
  CORROSIVE:{fixtures:['acid_trapped_smuggler','acid_etch_circuit','fragile_stalactite_nest','hydrostatic_scale'],
    assays:['silt_press','condensate_sampler']},
  FOUNDRY:{fixtures:['blast_furnace_sluice','thermite_weld_safe','eddy_brake_pendulum','overload_smelter'],
    assays:['quench_sampler','cinder_sieve']},
  FROZEN_VAULT:{fixtures:['cryo_seal_vault','siphon_oil_cistern','fragile_stalactite_nest','steam_turbine_cache'],
    assays:['quench_sampler','condensate_sampler']},
  CRYSTAL_HALL:{fixtures:['prism_beam_lock','resonance_bell_shrine','smoke_sensor_trap','unpowered_drone'],
    assays:['crystal_resonator','vent_kite']},
};
// These existing mechanisms work as flush wall fittings: their solvers drive real impacts,
// temperature, steam, inventory or signed trade-offs without needing a collision-bearing casing.
const wallFittings:Record<BiomeId,DrawId[]>={
  MINES:['resonance_bell_shrine','overload_smelter','thermal_altar'],
  FLOODED:['steam_turbine_cache','unpowered_drone','thermal_overclock_bench'],
  CORROSIVE:['alchemist_blood_distiller','steam_turbine_cache','thermal_overclock_bench'],
  FOUNDRY:['thermal_altar','thermal_overclock_bench','overload_smelter'],
  FROZEN_VAULT:['steam_turbine_cache','thermal_altar','overload_smelter'],
  CRYSTAL_HALL:['prism_beam_lock','resonance_bell_shrine','thermal_overclock_bench'],
};
const shift=<T>(a:T[],i:number)=>[...a.slice(i%a.length),...a.slice(0,i%a.length)];
const distinct=<T>(a:T[])=>Array.from(new Set(a));
function space(d:DungeonLab,p:Point){
  const w=d.sim.world;
  if(p.x<16||p.y<20||p.x>w.width-16||p.y>w.height-8)return false;
  for(let y=p.y-12;y<p.y;y++)for(let x=p.x-3;x<p.x+3;x++){
    const m=w.mat[y*w.width+x];
    if(m!==AIR&&phase[m]===SOLID)return false;
  }
  return true;
}
function sitesIn(region:Region,t:TowerLayout){
  const combined=distinct([...region.path,...region.returnPath].map(p=>p.x+':'+p.y)).map(s=>{
    const [x,y]=s.split(':').map(Number);return {x,y};
  });
  return combined.filter(p=>dist(p,region.cache)<245 && dist(p,t.spawn)>177)
    .sort((a,b)=>Math.abs(dist(a,region.cache)-68)-Math.abs(dist(b,region.cache)-68));
}
function optionalAreas(t:TowerLayout){
  return (t.regionalJourneys??[]).map((region,id)=>({region,id,points:sitesIn(region,t)}))
        .filter(a=>a.points.length&&(!a.region.reward||t.chests.some(c=>dist(c,a.region.reward!)<1)));
}
export function installRegionalFieldwork(d:DungeonLab,t:TowerLayout,blocked:Point[],find:Find,
  mount:(q:EventSite)=>void,reserved:readonly Point[]=[]){
  if(!t.grammar||!t.regionalJourneys?.length)return;
  const e=d.run.expedition,areas=optionalAreas(t),profile=profiles[t.biomeId],road=t.journey??[];
  const key=d.run.seed+':galleries:'+t.depth, fixtures=shift(profile.fixtures,hash(key));
  const order=distinct([...profile.assays,...shift(assays,hash(key+':assay'))]);
  const all=[...blocked,...e.events,...e.storySites,...t.biomeDevices??[]];
  if(t.riggingStation)all.push(t.riggingStation);
  const marker=(points:Point[],extra:Point[]=[])=>points.find(p=>space(d,p)&&
    !all.some(a=>dist(a,p)<35)&&!extra.some(a=>dist(a,p)<40)&&!road.some(a=>dist(a,p)<49));
  const add=(q:EventSite,area:number,approach:Point,assay=false)=>{
    q.field={area,approach,...(assay?{assay:true as const}:{})};e.events.push(q);all.push(q);return q;
  };
  // Only an OPTIONAL generated reward can be locked. Install its rack in a DISTINCT returnable gallery.
  const ordinary=(p:Point)=>t.chests.some(q=>dist(q,p)<1)&&!reserved.some(q=>dist(q,p)<1)&&
    (!t.coreCache||dist(p,t.coreCache)>1);
  const sorted=areas.filter(a=>a.region.reward&&ordinary(a.region.reward))
    .sort((a,b)=>Number(!!b.region.district)-Number(!!a.region.district)||
    dist(b.region.cache,t.spawn)-dist(a.region.cache,t.spawn));
  let installed=false;
  for(const lock of sorted){
    if(installed)break;
    const dest=lock.region.reward!;
    const sources=areas.filter(s=>s.id!==lock.id).sort((a,b)=>a.region.entry-b.region.entry);
    for(const src of sources){
      const p=bestKeyLanding(d.sim.world,src.points.filter(v=>dist(v,dest)>180&&space(d,v)&&
        !all.some(a=>dist(a,v)<35)&&!road.some(a=>dist(a,v)<49)),v=>Math.abs(dist(v,src.region.cache)-68));
      if(!p)continue;
      const q=add(makeEvent('gallery_key',p.x,p.y,hash(key+':rack')),src.id,p,true);
      q.field!.key='latched';q.field!.lock={...dest};installed=true;break;
    }
    if(!installed){
      const ahead=road.slice(1,lock.region.entry+1).filter(v=>dist(v,t.spawn)>177&&dist(v,dest)>180&&
        space(d,v)&&!all.some(a=>dist(a,v)<35));
      const p=bestKeyLanding(d.sim.world,ahead,v=>dist(v,t.riggingStation??t.spawn));
      if(p){
        const q=add(makeEvent('gallery_key',p.x,p.y,hash(key+':rack')),areas.length+2,p,true);
        q.field!.key='latched';q.field!.lock={...dest};q.field!.stop='approach';installed=true;
      }
    }
  }
  // A one-way optional escape may have a sampler, never a stranded key or a locked portal.
  const escape=t.escapeTrail;
  if(escape?.reward&&escape.path.length&&t.chests.some(p=>dist(p,escape.reward!)<1)){
    const ep={...escape,cache:escape.reward,returnAt:escape.entry,returnPath:[]};
    areas.push({region:ep,id:(t.regionalJourneys??[]).length,points:sitesIn(ep,t)});
    all.push(escape.portal);
  }
  const mainDistance=(p:Point)=>road.reduce((best,a)=>Math.min(best,dist(a,p)),Infinity);
  let equipped=0;
  const wall=shift(wallFittings[t.biomeId],hash(key+':wall'));
  for(const a of areas){
    const choices=fixtures.filter(id=>!e.seen.includes(id)&&!e.events.some(q=>q.id===id));
    const near=a.points.filter(p=>mainDistance(p)>70);
    const pt=choices.length&&equipped<3&&near.length?find(near,all):undefined;
    if(pt){
      const id=choices[0],roll=hash(key+':'+a.id+':'+id);
      const q=makeEvent(id,pt.x,pt.y,roll);
      const approach=pt.approach??near.reduce((best,p)=>dist(p,pt)<dist(best,pt)?p:best);
      add(q,a.id,approach);q.field!.mounted=true;mount(q);e.seen.push(id);equipped++;continue;
    }
    const p=marker(near);if(!p)continue;
    const fitting=equipped<3?wall.find(id=>!e.seen.includes(id)&&!e.events.some(q=>q.id===id)):undefined;
    if(fitting){
      add(makeEvent(fitting,p.x,p.y,hash(key+':fitting:'+a.id)),a.id,p);
      e.seen.push(fitting);equipped++;continue;
    }
    const id=order.find(v=>!e.events.some(q=>q.id===v));if(!id)continue;
    add(makeEvent(id,p.x,p.y,hash(key+':'+a.id)),a.id,p,true);
  }
  // The trip back can offer a second, different experiment, not a row of identical chests.
  // Serialize only optional real sites; a short branch without two distinct landings stays uncluttered.
  const returns=[...areas].filter(a=>a.region.returnPath.length>2).sort((a,b)=>
    Number(!!b.region.district)-Number(!!a.region.district)||b.region.returnPath.length-a.region.returnPath.length);
  let added=0;
  for(const a of returns){
    if(added>=3)break;
    const own=e.events.filter(q=>q.field?.area===a.id);
    if(!own.length||own.length>1)continue;
    const id=order.find(v=>!e.events.some(q=>q.id===v));if(!id)break;
    const points=a.region.returnPath.filter(p=>dist(p,t.spawn)>177&&mainDistance(p)>60&&
      own.every(q=>dist(p,q)>=75)&&a.region.path.every(v=>dist(v,p)>32));
    const p=marker(points);if(!p)continue;
    const q=add(makeEvent(id,p.x,p.y,hash(key+':return:'+a.id)),a.id,p,true);
    q.field!.returnLeg=true;added++;
  }
}
