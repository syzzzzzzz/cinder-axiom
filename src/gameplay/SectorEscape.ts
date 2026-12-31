import { districtAt,type ExplorationDistrict } from './ExplorationDistricts';
import { leastEffortPath,type WalkPoint } from './RouteSearch';
import type { RegionalJourney } from './RegionalJourneys';
import type { TowerRect } from './TowerGen';

type Edge={to:number;cost:number};
export type EscapeTrail={district:string;entry:number;path:WalkPoint[];portal:TowerRect;reward?:WalkPoint};
const key=(p:WalkPoint)=>`${p.x}:${p.y}`;
const dist=(a:WalkPoint,b:WalkPoint)=>Math.hypot(a.x-b.x,a.y-b.y);

/** A genuine alternative descent for a reachable district that cannot economically return on foot.
 * This is not counted as a rejoining loop. The ordinary main exit remains usable. */
export function sectorEscape(positions:readonly WalkPoint[],main:readonly WalkPoint[],
  edges:(i:number)=>Iterable<Edge>,districts:readonly ExplorationDistrict[],regions:readonly RegionalJourney[],
  safePortal:(p:WalkPoint)=>TowerRect|undefined):EscapeTrail|undefined{
  const missing=districts.filter(r=>!regions.some(q=>q.district===r.id));
  if(!missing.length)return;
  const n=positions.length,identity=new Map(positions.map((p,i)=>[key(p),i])),anchors=new Map<number,number>();
  main.forEach((p,i)=>{const j=identity.get(key(p));if(j!==undefined&&!anchors.has(j))anchors.set(j,i);});
  const candidates:{at:number;district:string;portal:TowerRect;score:number}[]=[];
  for(let i=0;i<n;i++){
    const p=positions[i],district=districtAt(missing,p);
    if(!district||anchors.has(i))continue;
    const offset=Math.min(...main.map(q=>dist(p,q)));
    if(offset<95)continue;
    const portal=safePortal(p);if(!portal)continue;
    candidates.push({at:i,district:district.id,portal,score:offset+Math.min(180,p.y-district.y)*.3});
  }
  candidates.sort((a,b)=>b.score-a.score||a.at-b.at);
  function* advance(i:number){
    if(i===n){for(const [to,at] of anchors)if(at<main.length-1)yield {to,cost:1};return;}
    for(const e of edges(i))if(!anchors.has(e.to))yield e;
  }
  for(const q of candidates.slice(0,20)){
    const path=leastEffortPath(n+1,n,i=>i===q.at,advance).slice(1);
    if(path.length<3)continue;
    return {entry:anchors.get(path[0])!,district:q.district,portal:q.portal,path:path.map(i=>positions[i])};
  }
}
