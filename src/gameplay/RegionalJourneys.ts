import { districtAt,type ExplorationDistrict } from './ExplorationDistricts';
import { leastEffortPath, type WalkPoint } from './RouteSearch';
import type { JourneyBranch } from './RouteBranches';

type Edge={to:number;cost:number};
export type RegionalJourney={entry:number;returnAt:number;path:WalkPoint[];returnPath:WalkPoint[];
  cache:WalkPoint;reward?:WalkPoint;requiresOpticalGate?:boolean;district?:string};
const key=(p:WalkPoint)=>`${p.x}:${p.y}`;
const distance=(a:WalkPoint,b:WalkPoint)=>Math.hypot(a.x-b.x,a.y-b.y);

/** Assign distinct, distant galleries real returnable explorations. A pocket with no way out is not
 * a reward site. This differs from a rejoining loop: a side room can return through its own entrance. */
export function regionalJourneys(positions:readonly WalkPoint[],main:readonly WalkPoint[],
  edges:(i:number)=>Iterable<Edge>,loops:readonly JourneyBranch[],eligible:(p:WalkPoint)=>boolean,
  districts:readonly ExplorationDistrict[]=[]){
  const n=positions.length,identity=new Map(positions.map((p,i)=>[key(p),i]));
  const anchors=new Map<number,number>();
  main.forEach((p,i)=>{const j=identity.get(key(p));if(j!==undefined&&!anchors.has(j))anchors.set(j,i);});
  if(anchors.size<6)return [];
  const out:RegionalJourney[]=[],covered=[...main,...loops.flatMap(b=>b.path)],rejected=new Set<number>();
  const far=new Float64Array(n).fill(Infinity);
  const allowed=Uint8Array.from(positions,p=>Number(eligible(p)));
  const districtByPose=positions.map(p=>districtAt(districts,p)),served=new Set<string>();
  function include(path:readonly WalkPoint[]){
    for(let i=0;i<n;i++)for(const p of path)far[i]=Math.min(far[i],distance(positions[i],p));
  }
  include(covered);
  for(let trial=0;trial<20&&out.length<6;trial++){
    const cells=new Map<string,{i:number;count:number;distance:number;priority:number}>();
    for(let i=0;i<n;i++){
      const p=positions[i];
      const district=districtByPose[i],priority=district&&!served.has(district.id)?1000:0;
      if(far[i]<(priority?32:120)||rejected.has(i)||anchors.has(i)||!allowed[i])continue;
      const cell=`${Math.floor(p.x/224)}:${Math.floor(p.y/176)}`,old=cells.get(cell);
      if(!old)cells.set(cell,{i,count:1,distance:far[i],priority});
      else{old.count++;if(priority+far[i]>old.priority+old.distance){
        old.i=i;old.distance=far[i];old.priority=priority;
      }}
    }
    const choices=[...cells.values()].sort((a,b)=>b.priority+b.distance+Math.min(30,b.count)*3-
      (a.priority+a.distance+Math.min(30,a.count)*3)||a.i-b.i);
    if(!choices.length)break;
    const target=choices[0].i;rejected.add(target);
    const rejectPocket=()=>{for(let i=0;i<n;i++)if(distance(positions[i],positions[target])<106)rejected.add(i);};
    function* approach(i:number){
      if(i===n){for(const [to,at] of anchors)if(at>=0&&at<main.length-1)yield {to,cost:1};return;}
      for(const e of edges(i))if(!anchors.has(e.to))yield e;
    }
    const path=leastEffortPath(n+1,n,i=>i===target,approach).slice(1);
    if(path.length<2){rejectPocket();continue;}
    const back=leastEffortPath(n,target,i=>anchors.has(i),edges);
    if(back.length<2){rejectPocket();continue;}
    const a=anchors.get(path[0])!,b=anchors.get(back[back.length-1])!;
    const places=path.map(i=>positions[i]),returnPath=back.map(i=>positions[i]);
    const length=[places,returnPath].reduce((sum,line)=>sum+line.slice(1).reduce((k,q,i)=>
      k+distance(q,line[i]),0),0);
    if(length>2400){rejectPocket();continue;}
    const district=districtByPose[target]?.id;
    if(district)served.add(district);
    out.push({entry:a,returnAt:b,path:places,returnPath,cache:positions[target],...(district&&{district})});
    include([...places,...returnPath]);
  }
  return out;
}
