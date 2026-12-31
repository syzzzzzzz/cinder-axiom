import { leastEffortPath, type WalkPoint } from './RouteSearch';

export type JourneyBranch = { start:number; end:number; path:WalkPoint[]; cache:WalkPoint;
  offset:number; reward?:WalkPoint };
type Edge = { to:number; cost:number };
const dist=(a:WalkPoint,b:WalkPoint)=>Math.hypot(a.x-b.x,a.y-b.y);
const key=(p:WalkPoint)=>p.x+':'+p.y;
function segmentDistance(p:WalkPoint,a:WalkPoint,b:WalkPoint){
  const dx=b.x-a.x,dy=b.y-a.y,l2=dx*dx+dy*dy;
  const t=l2?Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/l2)):0;
  return Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy);
}

/** A branch must leave the main corridor, use a genuinely different reachable gallery and rejoin
 * at a later physical stance. A dead end, duplicated path or disconnected room never counts. */
export function findRouteBranches(positions:readonly WalkPoint[],main:readonly WalkPoint[],
  edges:(i:number)=>Iterable<Edge>):JourneyBranch[]{
  if(main.length<6||positions.length<12)return [];
  const n=positions.length,identities=new Map(positions.map((p,i)=>[key(p),i]));
  const route=main.map(p=>identities.get(key(p))??-1),index=new Map<number,number>();
  const progress=[0];
  for(let i=0;i<main.length;i++){
    if(i)progress[i]=progress[i-1]+dist(main[i],main[i-1]);
    if(route[i]>=0&&!index.has(route[i]))index.set(route[i],i);
  }
  const offset=positions.map(q=>main.slice(1).reduce((m,b,i)=>Math.min(m,segmentDistance(q,main[i],b)),Infinity));
  const total=progress[progress.length-1],out:JourneyBranch[]=[],used=new Set<number>();
  // More than one branch is permitted but only different galleries are counted.
  for(const fraction of [.22,.42,.62,.34]){
    if(out.length>=2)break;
    const start=progress.findIndex((v,i)=>v>=total*fraction&&route[i]>=0);
    if(start<0||start>=main.length-4)continue;
    const validEnd=(i:number)=>{
      const at=index.get(i);
      return at!==undefined&&at>start+2&&progress[at]-progress[start]>=128&&
        progress[at]-progress[start]<=Math.max(420,total*.43);
    };
    function* branchEdges(state:number){
      const i=state%n,far=state>=n;
      for(const e of edges(i)){
        if(used.has(e.to))continue;
        if(index.has(e.to)&&(!validEnd(e.to)||!far))continue;
        if(!index.has(e.to)&&offset[e.to]<20&&dist(positions[e.to],main[start])>76)continue;
        const reached=far||offset[e.to]>=76;
        yield {to:e.to+(reached?n:0),cost:e.cost+Math.max(0,35-offset[e.to])*.8};
      }
    }
    const nodes=leastEffortPath(2*n,route[start],i=>i>=n&&validEnd(i%n),branchEdges).map(i=>i%n);
    if(nodes.length<5||new Set(nodes).size!==nodes.length)continue;
    const end=index.get(nodes[nodes.length-1])!;
    const side=nodes.reduce((a,b)=>offset[b]>offset[a]?b:a,nodes[0]);
    if(offset[side]<76)continue;
    const path=nodes.map(i=>positions[i]);
    const length=path.slice(1).reduce((sum,p,i)=>sum+dist(p,path[i]),0);
    if(length>3*(progress[end]-progress[start])+160)continue;
    out.push({start,end,path,cache:positions[side],offset:offset[side]});
    for(const i of nodes)if(!index.has(i))used.add(i);
  }
  return out;
}
