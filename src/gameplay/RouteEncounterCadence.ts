import { AIR, WATER, METAL, SOLID, POWDER, WOOD, SPARK, GLASS, ICE, CRYSTAL, PRISM_CRYSTAL,
  phase } from '../core/materials';
import type { GridWorld } from '../core/GridWorld';
import type { TowerLayout } from './TowerGen';
import type { EnemyKind, EnemySpawn } from './WorldGen';
import type { Encounter } from './EncounterTrail';
import { BIOMES } from './Biomes';
import { enemyStats } from './EnemyBody';
import { insideLandmark } from './RouteSearch';

type Point={x:number;y:number};
type Site={p:Point;guards:EnemySpawn[];at:number};
const dist=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);
export function routeArc(path:readonly Point[]){
  const a=[0];for(let i=1;i<path.length;i++)a.push(a[i-1]+dist(path[i],path[i-1]));return a;
}
/** Ordered projection; one physical node may appear twice on the way back from a landmark. */
export function projectCamps(path:readonly Point[],camps:readonly Encounter[],arc=routeArc(path)){
  const n=path.length,m=camps.length;
  if(!m||!n)return [];
  const previous=Array.from({length:m},()=>new Int32Array(n).fill(-1));
  let costs=Float64Array.from(path,p=>dist(p,{x:camps[0].x,y:camps[0].y+6}));
  for(let i=1;i<m;i++){
    const next=new Float64Array(n);let best=0;
    for(let j=0;j<n;j++){
      if(costs[j]<costs[best])best=j;
      previous[i][j]=best;next[j]=costs[best]+dist(path[j],{x:camps[i].x,y:camps[i].y+6});
    }
    costs=next;
  }
  let j=costs.reduce((best,v,i)=>v<costs[best]?i:best,0);const out:number[]=[];
  for(let i=m-1;i>=0;i--){out.push(arc[j]);j=previous[i][j];}
  return out.reverse();
}

function battleStrip(w:GridWorld,a:Point,b:Point,height:number){
  const first=Math.min(a.x,b.x)-9,last=Math.max(a.x,b.x)+9,y=a.y;
  if(a.y!==b.y||first<32||last>=w.width-32||y-height<25||y+4>=w.height-32)return false;
  // Substantial footing and a clear headroom corridor; never fight on a dangling board or a
  // near-empty landing above a fatal shaft. Do not cut/paint the real raster to create a camp.
  for(let x=first;x<=last;x++){
    for(let i=y-height;i<y;i++)if(w.mat[i*w.width+x]!==AIR)return false;
    for(let i=y;i<y+4;i++){
      const m=w.mat[i*w.width+x];if(m===AIR||m===WOOD||m===SPARK||phase[m]!==SOLID)return false;
    }
  }
  return true;
}
/** A structural timber gallery is quite different from a tiny hanging one-way platform. A lone
 * non-explosive sentry may occupy a long, four-pixel-thick span with genuine player headroom. */
function catwalk(w:GridWorld,p:Point,height=14){
  const {x,y}=p;
  if(x-28<32||x+28>=w.width-32||y-height<25||y+4>=w.height-32)return false;
  let timber=false;
  for(let col=x-28;col<=x+28;col++){
    for(let b=y-height;b<y;b++)if(w.mat[b*w.width+col]!==AIR)return false;
    for(let b=y;b<y+4;b++){
      const m=w.mat[b*w.width+col];
      if(m===AIR||m===SPARK||phase[m]!==SOLID)return false;
      if(m===WOOD)timber=true;
    }
  }
  return timber;
}
// A narrow but genuine four-layer perch may witness a nearby flying scout in the core. It
// is not a mandatory combat platform: the optional scout cannot become the main waypoint.
function firingLedge(w:GridWorld,p:Point){
  for(let x=p.x-6;x<=p.x+6;x++){
    for(let y=p.y-12;y<p.y;y++)if(w.mat[y*w.width+x]!==AIR)return false;
    for(let y=p.y;y<p.y+4;y++){
      const m=w.mat[y*w.width+x];if(m===AIR||m===SPARK||phase[m]!==SOLID)return false;
    }
  }
  return true;
}
// Match the existing enemy line-of-sight material classes; stone separates vertically stacked fights.
function sight(w:GridWorld,a:Point,b:Point){
  const n=Math.max(1,Math.ceil(dist(a,b)));
  for(let i=0;i<=n;i++){
    const x=Math.floor(a.x+(b.x-a.x)*i/n),y=Math.floor(a.y-7+(b.y-a.y)*i/n),m=w.mat[y*w.width+x];
    if(m!==AIR&&m!==GLASS&&m!==ICE&&m!==CRYSTAL&&m!==PRISM_CRYSTAL&&
      (phase[m]===SOLID||phase[m]===POWDER))return false;
  }
  return true;
}
const separated=(w:GridWorld,p:Point,q:Point,span:number)=>dist(p,q)>=span||dist(p,q)>=48&&!sight(w,p,q);
const foot=(q:EnemySpawn)=>({x:q.x+(enemyStats[q.kind][0]+(q.elite?2:0))/2,
  y:q.y+enemyStats[q.kind][1]+(q.elite?2:0)});
const spawn=(p:Point,kind:EnemyKind,encounter:number):EnemySpawn=>{
  const [width,height]=enemyStats[kind];return {x:p.x-(width>>1),y:p.y-height,kind,encounter};
};

/** Supplement sparse excursions without altering generation seeds, room masonry or old camp rewards.
 * Density caps are a maximum, not targets: a narrow or occupied route gets a shorter encounter list. */
export function enrichRouteEncounters(w:GridWorld,t:TowerLayout,poses:readonly Point[]){
  const main=t.journey??[],camps=t.encounters??[];
  if(!t.grammar||t.depth>3||t.cathedral||t.arena||t.native||main.length<3||camps.length<2)return;
  const arc=routeArc(main),total=arc.at(-1)!,at=projectCamps(main,camps,arc);
  for(const [i,c] of camps.entries())c.routeAt=at[i];
  const centers=camps.map(c=>({x:c.x,y:c.y+6}));
  // Preserve old isolated ecology sentries and every authored terrain/pressure site. Give those
  // sentries the existing watch behaviour, but keep their previous individual drop semantics.
  for(const e of t.enemies)if(e.encounter===undefined&&!e.elite&&main.every(p=>dist(p,foot(e))>85)){
    const p=foot(e);e.encounter=camps.length;
    camps.push({x:p.x,y:p.y-6,optional:true,supplemental:true,patrol:true});centers.push(p);
  }
  const protectedSites=[t.spawn,t.exit,...t.chests,...t.entities??[],...t.biomeDevices??[]];
  if(t.riggingStation)protectedSites.push(t.riggingStation);
  if(t.escapeTrail)protectedSites.push(t.escapeTrail.portal);
  const roster=BIOMES[t.biomeId].enemies;
  const legal=(p:Point)=>dist(p,t.spawn)>200&&dist(p,t.exit)>65&&
    !t.chests.some(q=>dist(p,q)<65)&&!protectedSites.some(q=>dist(p,q)<36)&&
    (!t.riggingStation||dist(p,t.riggingStation)>76)&&centers.every(q=>separated(w,p,q,124))&&
    t.enemies.every(q=>separated(w,p,foot(q),76));
  const safe=poses.filter(p=>legal(p)&&(battleStrip(w,p,p,14)||catwalk(w,p)));
  function pair(p:Point,route:number,side=false):Site|undefined{
    if(!legal(p))return;
    const mates=safe.filter(q=>Math.abs(q.y-p.y)<=12&&Math.abs(q.x-p.x)>=16&&dist(p,q)<=48&&legal(q));
    const first=roster[(camps.length+t.depth)%2],second=roster[2+(camps.length+t.depth)%2];
    const kinds:EnemyKind[]=side?[second,first]:[first,second];
    const h=Math.max(18,enemyStats[kinds[0]][1]+5,enemyStats[kinds[1]][1]+5);
    for(const q of mates)if(p.y===q.y?battleStrip(w,p,q,h):
      battleStrip(w,p,p,h)&&battleStrip(w,q,q,h)&&sight(w,p,q)){
      return {p,at:route,guards:[spawn(p,kinds[0],camps.length),spawn(q,kinds[1],camps.length)]};
    }
  }
  function solo(p:Point,route:number):Site|undefined{
    const kinds=[roster[2+(camps.length+t.depth)%2],roster[2+(camps.length+t.depth+1)%2],roster[0],roster[1]];
    if(!legal(p))return;
    let kind=kinds.find(k=>battleStrip(w,p,p,Math.max(14,enemyStats[k][1]+3)));
    if(!kind){
      const quiet:Record<TowerLayout['biomeId'],EnemyKind>={MINES:'rock_shell_carrier',FLOODED:'ARC_DRONE',
        CORROSIVE:'alkaline_spore_sac',FOUNDRY:'mag_lev_hammerguard',FROZEN_VAULT:'FROST_MOTH',
        CRYSTAL_HALL:'refracting_prism_wraith'};
      if(catwalk(w,p,Math.max(14,enemyStats[quiet[t.biomeId]][1]+3)))kind=quiet[t.biomeId];
    }
    if(kind)return {p,at:route,guards:[spawn(p,kind,camps.length)]};
  }
  // In a tall reservoir or shaft, a verified nearby firing platform can support the biome's
  // EXISTING hover/aquatic enemy. Never label an ordinary ground creature as a flier.
  const habitat:Partial<Record<TowerLayout['biomeId'],EnemyKind[]>>={
    FLOODED:['arcing_hydra','ARC_DRONE'],FOUNDRY:['mag_lev_hammerguard','FIRE_WISP'],
    FROZEN_VAULT:['FROST_MOTH'],CRYSTAL_HALL:['refracting_prism_wraith','CRYSTAL_SPIRIT'],
    CORROSIVE:['acid_drip_leech'],
  };
  function habitatScout(p:Point,route:number,core=false):Site|undefined{
    if(!legal(p)||!(battleStrip(w,p,p,14)||catwalk(w,p)||core&&firingLedge(w,p)))return;
    for(const kind of habitat[t.biomeId]??[]){
      const [width,height]=enemyStats[kind],aquatic=kind==='arcing_hydra',ceiling=kind==='acid_drip_leech';
      for(const dx of [-24,24,-36,36])for(const dy of aquatic?[8,16,24]:[-12,-20,-28,16,32]){
        const at={x:p.x+dx,y:p.y+dy},g=spawn(at,kind,camps.length);
        if(core&&!insideLandmark(at,t.landmark!,.12))continue;
        if(!legal(at)||!sight(w,p,at)||g.x<32||g.y<32||g.x+width>=w.width-32||
          g.y+height>=w.height-32)continue;
        let clear=true,wet=0,metal=0;
        for(let x=g.x-2;x<g.x+width+2&&clear;x++){
          for(let y=g.y-1;y<g.y+height+1;y++){
            const material=w.mat[y*w.width+x];
            if(material===WATER&&aquatic){wet++;continue;}
            if(material!==AIR){clear=false;break;}
          }
          if(w.mat[(g.y-2)*w.width+x]===METAL)metal++;
        }
        if(!clear||aquatic&&wet<width*height*.65||ceiling&&metal<width*.6)continue;
        return {p,at:route,guards:[g]};
      }
    }
  }
  const install=(site:Site,optional=false)=>{
    camps.push({x:site.p.x,y:site.p.y-6,routeAt:site.at,supplemental:true,...(optional&&{optional:true})});
    t.enemies.push(...site.guards);
    for(const g of site.guards)t.entities?.push({x:g.x,y:g.y,kind:'E'});
    centers.push(site.p);
  };
  const maxGap=460-(t.depth-1)*65,maxExtra=3+t.depth;
  for(let round=0;round<maxExtra;round++){
    const order=[0,...camps.filter(c=>!c.optional).map(c=>c.routeAt!).sort((a,b)=>a-b),total];
    const gaps=order.slice(1).map((b,i)=>({a:order[i],b,span:b-order[i]}));
    const coreMissing=!!t.landmark&&!t.enemies.some(e=>insideLandmark(foot(e),t.landmark!,.12));
    const options=gaps.filter(g=>g.span>maxGap||coreMissing&&g.span>240).sort((a,b)=>b.span-a.span);
    let choose:Site|undefined;
    for(const g of options){
      // Do not insert a new mandatory waypoint before the novice's established first two camps.
      if(t.depth===1&&g.b<=at[1]+1)continue;
      const middle=(g.a+g.b)/2,candidates:{p:Point;at:number;score:number}[]=[];
      for(const p of safe){
        if(!legal(p))continue;
        let best=Infinity,index=-1;
        for(let i=0;i<main.length;i++)if(arc[i]>=g.a+112&&arc[i]<=g.b-112){
          const d=dist(main[i],p);if(d<best){best=d;index=i;}
        }
        if(index<0||best>78||main.some((v,i)=>arc[i]<g.a-70&&dist(p,v)<48&&sight(w,p,v)))continue;
        const inside=!!t.landmark&&insideLandmark(p,t.landmark,.12);
        if(g.span<=maxGap&&!inside)continue;
        candidates.push({p,at:arc[index],score:best*2.7+Math.abs(arc[index]-middle)-(coreMissing&&inside?125:0)});
      }
      candidates.sort((a,b)=>a.score-b.score);
      if(coreMissing)for(const q of candidates){
        if(insideLandmark(q.p,t.landmark!,.12)){choose=pair(q.p,q.at)??habitatScout(q.p,q.at)??solo(q.p,q.at);}
        if(choose)break;
      }
      if(!choose)for(const q of candidates){choose=pair(q.p,q.at);if(choose)break;}
      if(!choose)for(const q of candidates){choose=habitatScout(q.p,q.at)??solo(q.p,q.at);if(choose)break;}
      if(choose)break;
    }
    if(!choose)break;install(choose);
  }

  if(t.landmark&&!t.enemies.some(e=>insideLandmark(foot(e),t.landmark!,.12))){
    const inner=poses.filter(p=>insideLandmark(p,t.landmark!,.06)&&main.some(q=>dist(p,q)<80)&&legal(p))
      .sort((a,b)=>dist(a,{x:t.landmark!.x+t.landmark!.width*.5,y:t.landmark!.y+t.landmark!.height*.5})-
        dist(b,{x:t.landmark!.x+t.landmark!.width*.5,y:t.landmark!.y+t.landmark!.height*.5}));
    for(const p of inner){const scout=habitatScout(p,0,true);if(scout){install(scout,true);break;}}
  }
  // Returning branch groups have the same finite watch/kick/loot behaviour as a real main camp,
  // but the main wayfinder must never force an optional route or pull a player up a sealed shaft.
  const side=[...(t.journeyBranches??[]).map(b=>b.path),...(t.regionalJourneys??[]).map(b=>b.path)];
  let optional=0;
  for(const path of side){
    if(optional>=Math.min(t.depth+1,3)||path.length<5)continue;
    const len=routeArc(path),end=len.at(-1)!,mid=end*.6;
    const candidates=path.map((p,i)=>({p,s:Math.abs(len[i]-mid),a:len[i]})).filter(({p,a})=>
      a>48&&end-a>40&&legal(p)&&main.every(q=>separated(w,p,q,88))&&
      (battleStrip(w,p,p,14)||catwalk(w,p))).sort((a,b)=>a.s-b.s);
    let sideSite:Site|undefined;
    for(const q of candidates){sideSite=pair(q.p,q.a,true);if(sideSite)break;}
    if(!sideSite)for(const q of candidates){sideSite=solo(q.p,q.a)??habitatScout(q.p,q.a);if(sideSite)break;}
    if(sideSite){install(sideSite,true);optional++;}
  }
}
