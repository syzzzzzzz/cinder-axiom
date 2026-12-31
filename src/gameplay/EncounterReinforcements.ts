import type { GridWorld } from '../core/GridWorld';
import type { TowerLayout } from './TowerGen';
import type { EnemyKind, EnemySpawn } from './WorldGen';
import { BIOMES } from './Biomes';
import { enemyStats } from './EnemyBody';
import { insideLandmark } from './RouteSearch';
import { routeArc } from './RouteEncounterCadence';
import { battlePads, battleDistance as dist, clearBattleRay, enemyFoot, padRoster, canOccupy,
  type BattlePad, type BattlePoint as Point } from './EncounterPads';

type Located=BattlePad&{mainAt:number;mainOffset:number;side:number;sideOffset:number;core:boolean};
type Reserved=Point&{radius:number};
const volatile:readonly EnemyKind[]=['POWDER_BEETLE','marsh_gas_cyst','FIRE_WISP','crucible_solderer'];
const major:readonly EnemyKind[]=['MASON_GOLEM','STONE_TURRET','PRISM_TURRET','mag_lev_hammerguard'];
const center=(p:Point)=>({x:p.x,y:p.y+6});
function nearRoute(path:readonly Point[],p:Point){
  let best=Infinity,index=0;
  for(const [i,q] of path.entries()){
    const d=dist(q,p);if(d<best){best=d;index=i;}
  }
  return {index,offset:best};
}
/** Only called on the real furnished host, before Enemies.reset. Leaves pre-existing
 * terrain, contracts, chests, devices, workshop, keys and route topology untouched. */
export function reinforceEncounters(w:GridWorld,t:TowerLayout,poses:readonly Point[],extra:readonly Reserved[]=[]){
  const main=t.journey??[],groups=t.encounters??[];
  if(!t.grammar||t.depth>3||t.cathedral||t.arena||t.native||main.length<3||groups.length<2)return;
  const depth=t.depth,cap=[0,43,54,64][depth],target=[0,38,50,59][depth];
  const maxGroup=depth===3?6:5,arc=routeArc(main),total=arc.at(-1)!;
  const sides=[...(t.journeyBranches??[]).map(b=>b.path),...(t.regionalJourneys??[])
    .map(b=>[...b.path,...b.returnPath]),...(t.escapeTrail?[t.escapeTrail.path]:[])];
  const reserved:Reserved[]=[...extra,{...t.spawn,radius:218},{...t.exit,radius:64},
    ...t.chests.map(p=>({...p,radius:36})),...(t.biomeDevices??[]).map(p=>({...p,radius:32})),
    ...(t.entities??[]).filter(e=>e.kind!=='E').map(p=>({...p,radius:22}))];
  if(t.riggingStation)reserved.push({...t.riggingStation,radius:64});
  if(t.escapeTrail)reserved.push({...t.escapeTrail.portal,radius:64});
  const first=depth===1?groups.slice(0,2).map(center):[];
  const blocked=(p:Point)=>reserved.some(q=>dist(p,q)<q.radius)||first.some(q=>
    dist(p,q)<88||dist(p,q)<128&&clearBattleRay(w,p,q));
  const pads:Located[]=battlePads(w,poses,t.biomeId).filter(q=>!blocked(q.p)&&!blocked(q.witness)).map(q=>{
    const near=nearRoute(main,q.witness),side=sides.map(path=>nearRoute(path,q.witness).offset);
    const i=side.reduce((k,v,j)=>k<0||v<side[k]?j:k,-1),sideOffset=side[i]??Infinity;
    return {...q,mainAt:arc[near.index],mainOffset:near.offset,side:i,sideOffset,
      core:!!t.landmark&&insideLandmark(q.witness,t.landmark,.12)};
  }).filter(q=>q.mainOffset<=84||q.sideOffset<=72||q.core);
  const roster=BIOMES[t.biomeId].enemies;
  const additions:EnemySpawn[]=[];
  const members=(id:number)=>t.enemies.filter(e=>e.encounter===id);
  function separate(p:Point,others:readonly EnemySpawn[]){return others.every(e=>dist(p,enemyFoot(e))>=20);}
  function pressure(p:Point,others:readonly EnemySpawn[]){
    return others.filter(e=>dist(p,enemyFoot(e))<124&&clearBattleRay(w,p,enemyFoot(e))).length;
  }
  function pick(p:Located,id:number,already:readonly EnemySpawn[],pack:readonly EnemySpawn[]){
    if(!separate(p.p,already))return;
    // Do not turn a single viewpoint into an entire-floor volley. Walls separate combat chambers.
    const limit=depth===1?8:depth===2?9:10;
    if(pressure(p.witness,already)>=limit||pressure(p.p,already)>=limit)return;
    const kinds=padRoster(t.biomeId,roster,p),start=(id+pack.length+depth)%Math.max(kinds.length,1);
    for(let i=0;i<kinds.length;i++){
      const kind=kinds[(i+start)%kinds.length],repeats=pack.filter(e=>e.kind===kind).length;
      if(repeats>=2||volatile.includes(kind)&&pack.some(e=>volatile.includes(e.kind))||
        major.includes(kind)&&(repeats>0||pack.filter(e=>major.includes(e.kind)).length>=2))continue;
      if(!canOccupy(w,p.p,kind))continue;
      const [width,height]=enemyStats[kind];
      return {kind,x:p.p.x-(width>>1),y:p.p.y-height,encounter:id};
    }
  }
  function draft(at:Point,id:number,limit:number,filter:(p:Located)=>boolean,old:readonly EnemySpawn[]=[]){
    const group:EnemySpawn[]=[];
    const spots=pads.filter(p=>filter(p)&&dist(p.p,at)<=62&&dist(p.witness,at)<=62&&
      clearBattleRay(w,at,p.p)).sort((a,b)=>dist(a.p,at)-dist(b.p,at));
    while(group.length<limit){
      let best:EnemySpawn|undefined,score=-Infinity;
      for(const p of spots){
        const g=pick(p,id,[...t.enemies,...group],[...old,...group]);if(!g)continue;
        const local=[...old,...group],spacing=local.reduce((s,q)=>Math.min(s,dist(p.p,enemyFoot(q))),62);
        const diversity=local.every(e=>e.kind!==g.kind)?14:0;
        const n=spacing+diversity-dist(at,p.p)*.34+(p.habitat==='floor'?5:0);
        if(n>score){best=g;score=n;}
      }
      if(!best)break;group.push(best);
    }
    return group;
  }
  function install(guards:EnemySpawn[]){
    const accepted=guards.slice(0,Math.max(0,cap-t.enemies.length));
    t.enemies.push(...accepted);additions.push(...accepted);
    for(const e of accepted)t.entities?.push({x:e.x,y:e.y,kind:'E'});
  }
  const groupSeparation=(p:Point)=>groups.every(c=>dist(center(c),p)>=(depth===1?94:80)||
    dist(center(c),p)>=40&&!clearBattleRay(w,center(c),p));
  const anchors=(within:(p:Located)=>boolean)=>{
    const unique=new Map<string,Located>();
    for(const p of pads)if(within(p)&&groupSeparation(p.witness)){
      const key=`${p.witness.x}/${p.witness.y}`;if(!unique.has(key))unique.set(key,p);
    }
    return [...unique.values()];
  };
  function addGroup(options:Located[],filter:(p:Located)=>boolean,wanted:number,min:number,optional:boolean){
    for(const site of options.slice(0,18)){
      const count=Math.min(wanted,cap-t.enemies.length);
      if(count<min)return false;
      const guards=draft(site.witness,groups.length,count,filter);
      if(guards.length<min)continue;
      groups.push({x:site.witness.x,y:site.witness.y-6,routeAt:site.mainAt,supplemental:true,
        ...(optional&&{optional:true})});install(guards);return true;
    }
    return false;
  }
  function fillMain(threshold:number,rounds:number,budget=target){
    for(let round=0;round<rounds&&t.enemies.length<budget;round++){
      const order=[0,...groups.filter(c=>!c.optional).map(c=>c.routeAt??arc[nearRoute(main,center(c)).index])
        .sort((a,b)=>a-b),total];
      const gaps=order.slice(1).map((b,i)=>({a:order[i],b,span:b-order[i]}))
        .filter(g=>g.span>threshold).sort((a,b)=>b.span-a.span);
      let done=false;
      for(const g of gaps){
        if(depth===1&&g.b<=(groups[1].routeAt??0)+1)continue;
        const fit=(p:Located)=>p.mainOffset<=58&&p.mainAt>=g.a+68&&p.mainAt<=g.b-68;
        const options=anchors(fit).sort((a,b)=>a.mainOffset*2+Math.abs(a.mainAt-(g.a+g.b)/2)-
          b.mainOffset*2-Math.abs(b.mainAt-(g.a+g.b)/2));
        if(addGroup(options,fit,depth===1?4:5,2,false)||addGroup(options,fit,2,1,false)){done=true;break;}
      }
      if(!done)break;
    }
  }
  fillMain(250-(depth-1)*30,depth+2,target-8);
  // Give the physical landmark its own actual encounter, rather than dumping remote filler
  // onto map borders. Optional encounters do not become mandatory exit waypoints.
  const coreCount=()=>t.landmark?t.enemies.filter(e=>insideLandmark(enemyFoot(e),t.landmark!,.12)).length:0;
  for(let round=0;t.landmark&&round<3&&coreCount()<4+2*depth&&t.enemies.length<target;round++){
    const fit=(p:Located)=>p.core;
    const opts=anchors(fit).sort((a,b)=>b.mainOffset-a.mainOffset);
    if(!addGroup(opts,fit,4,2,true)&&!addGroup(opts,fit,2,1,true))break;
  }
  // Each returning detour gets an independent group only where that detour actually differs
  // from the main route and can be visited from a real ledge. No duplicated path accounting.
  for(let i=0;i<sides.length&&t.enemies.length<target;i++){
    const fit=(p:Located)=>p.side===i&&p.sideOffset<=48&&p.mainOffset>=56;
    const rounds=depth>=2&&routeArc(sides[i]).at(-1)!>400?2:1;
    for(let n=0;n<rounds&&t.enemies.length<target;n++){
      const opts=anchors(fit).sort((a,b)=>b.mainOffset-a.mainOffset||a.sideOffset-b.sideOffset);
      if(!addGroup(opts,fit,depth===1?3:4,2,true))break;
    }
  }
  // Enlarge later established rooms only after the actual long gaps, core and detours have
  // had a chance to obtain guards. The first two D1 formations stay exactly as authored.
  for(let id=depth===1?2:0;id<groups.length&&t.enemies.length<target;id++){
    const c=groups[id],old=members(id),at=center(c);
    if(!old.length||old.length>=maxGroup)continue;
    const limit=Math.min(maxGroup-old.length,c.patrol?2:3,cap-t.enemies.length);
    install(draft(at,id,limit,p=>dist(p.witness,at)<=52,old));
  }
  fillMain(174-(depth-1)*12,depth+3);
  // If a real battle room still has capacity, extend a later pack up to six. Do not retry
  // generation or pad a cramped seed's total with unreachable spawns.
  for(let id=depth===1?2:0;id<groups.length&&t.enemies.length<target;id++){
    const c=groups[id],old=members(id),at=center(c);
    if(!old.length||old.length>=maxGroup)continue;
    install(draft(at,id,Math.min(maxGroup-old.length,target-t.enemies.length),p=>dist(p.witness,at)<=52,old));
  }
  return additions;
}
