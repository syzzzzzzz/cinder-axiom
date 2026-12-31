import type { JourneyBranch } from './RouteBranches';
import type { RegionalJourney } from './RegionalJourneys';
import type { GridWorld } from '../core/GridWorld';
import { AIR, SOLID, phase } from '../core/materials';
import type { WalkPoint } from './RouteSearch';

/** Project onto path distance rather than straight-line distance through floors or walls. */
export function journeyPosition(path: readonly WalkPoint[], p: WalkPoint) {
  let best=Infinity,at=0,index=0,travel=0;
  for(let i=0;i<path.length;i++){
    const q=path[i];
    if(i)travel+=Math.hypot(q.x-path[i-1].x,q.y-path[i-1].y);
    const d=Math.hypot(q.x-p.x,q.y-6-p.y);
    if(d<best){best=d;index=i;at=travel;}
  }
  return {index,at,offset:best};
}
function visible(w: GridWorld,a:WalkPoint,b:WalkPoint){
  const n=Math.ceil(Math.hypot(a.x-b.x,a.y-b.y));
  for(let i=1;i<n;i++){
    const x=Math.floor(a.x+(b.x-a.x)*i/n),y=Math.floor(a.y+(b.y-a.y)*i/n);
    const m=w.mat[y*w.width+x];
    if(m!==AIR&&phase[m]===SOLID)return false;
  }
  return true;
}
/** Prefer the next reachable turn over an arrow pointing at an objective behind a wall.
 * If the player has mined a shortcut, a clear straight shot deliberately wins. */
export function journeyTurn(w:GridWorld,path:readonly WalkPoint[],from:WalkPoint,to:WalkPoint):WalkPoint{
  if(path.length<2 || visible(w,from,to))return to;
  const a=journeyPosition(path,from),b=journeyPosition(path,to),dir=Math.sign(b.index-a.index);
  if(!dir || b.offset>140 || a.offset>140)return to;
  let choice:WalkPoint|undefined;
  for(let i=a.index+dir;i!==b.index+dir;i+=dir){
    const q={x:path[i].x,y:path[i].y-8};
    const d=Math.hypot(q.x-from.x,q.y-from.y);
    if(d<12)continue;
    if(d>112 || !visible(w,from,q))break;
    choice=q;
  }
  return choice??{x:path[a.index+dir].x,y:path[a.index+dir].y-8};
}

/** Keep guiding along the chosen side gallery until it rejoins the spine, rather than turning the
 * explorer back towards a sealed wall. Do not divert someone still on the main route to optional loot. */
export function routeForExplorer(main:readonly WalkPoint[],branches:readonly JourneyBranch[],
  from:WalkPoint,to:WalkPoint,regions:readonly RegionalJourney[]=[]){
  const a=journeyPosition(main,from),b=journeyPosition(main,to);
  for(const region of regions){
    const r=journeyPosition(region.returnPath,from),o=journeyPosition(region.path,from);
    if(Math.min(r.offset,o.offset)+24>=a.offset||Math.min(r.offset,o.offset)>=100)continue;
    const useBack=r.offset<=o.offset,anchor=useBack?region.returnAt:region.entry;
    const exit=useBack?region.returnPath:region.path.slice().reverse();
    return [...exit,...(b.index>=anchor?main.slice(anchor+1):main.slice(0,anchor).reverse())];
  }
  for(const branch of branches){
    const f=journeyPosition(branch.path,from),t=journeyPosition(branch.path,to);
    if(f.offset+24<a.offset&&f.offset<100||t.offset+24<b.offset&&t.offset<70){
      return [...main.slice(0,branch.start),...branch.path,...main.slice(branch.end+1)];
    }
  }
  return main;
}
