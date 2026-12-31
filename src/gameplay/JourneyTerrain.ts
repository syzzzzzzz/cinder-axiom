import { journeyPosition } from './JourneyProgress';
import { VAULT_W,VAULT_H } from './PhysicalVault';
import type { GridWorld } from '../core/GridWorld';
import { AIR, CRYSTAL, ICE, METAL, SOLID, STONE, phase } from '../core/materials';
import { CRACKED, FOUNDATION } from '../core/TerrainHardness';
import type { TowerLayout, TowerRect } from './TowerGen';
import type { WalkPoint } from './RouteSearch';

type Rect = TowerRect;
export type JourneyPiece = Rect & { kind: 'ramp' | 'ledge' | 'descent'; from: WalkPoint; to: WalkPoint };
const distance = (a: WalkPoint, b: WalkPoint) => Math.hypot(a.x-b.x,a.y-b.y);
const overlap = (a: Rect,b: Rect) => a.x<b.x+b.width && b.x<a.x+a.width && a.y<b.y+b.height && b.y<a.y+a.height;
const pointBox = (p: WalkPoint, r: number): Rect => ({x:p.x-r,y:p.y-r,width:2*r,height:2*r});
const hard = (m: number) => m!==AIR && phase[m]===SOLID;
const plain = (m: number) => m===AIR || m===STONE || m===ICE || m===METAL || m===CRYSTAL;

/** Carve only ordinary geology. No route dressing may bisect a puzzle, live reservoir, actor or vault. */
function reservations(d: TowerLayout): Rect[] {
  return [...d.journeyTerrain??[],...(d.vault?[{x:d.vault.x,y:d.vault.y,width:VAULT_W,height:VAULT_H}]:[]),
    ...d.pools.map(r=>({x:r.x-4,y:r.y-4,width:r.width+8,height:r.height+8})),
    ...d.weakPoints.map(r=>({...r,height:r.height+82})),
    ...(d.secretWall?[d.secretWall]:[]),...(d.grammar?.secretRoom?[d.grammar.secretRoom]:[]),
    ...(d.blueprintPlacement?[{x:d.blueprintPlacement.x*16,y:d.blueprintPlacement.y*16,
      width:d.blueprintPlacement.width*16,height:d.blueprintPlacement.height*16}]:[]),
    ...d.oneWayPlatforms, ...d.enemies.map(p=>pointBox(p,14)), ...d.chests.map(p=>pointBox(p,16)),
    ...(d.entities??[]).map(p=>pointBox(p,12)),... (d.biomeDevices??[]).map(p=>p.kind==='vent'?
      {x:p.chamber.x-20,y:p.chamber.y-16,width:p.chamber.width+40,height:p.chamber.height+32}:pointBox(p,70)),
    pointBox(d.spawn,40),pointBox(d.exit,26)];
}

/** A 32px-high walkable service ramp, stepped one pixel at a time instead of a tile-height wall.
 * Stage geometry, not an invisible collision override. Endpoints retain their original bearing strips. */
function ramp(w:GridWorld,a:WalkPoint,b:WalkPoint,reservations:readonly Rect[],bend=0):JourneyPiece|undefined{
  const left = Math.min(a.x,b.x), right = Math.max(a.x,b.x), dx=right-left;
  if(dx<28||Math.abs(a.y-b.y)+2*Math.abs(bend)>dx*.9||left<38||right>w.width-38)return;
  const start=a.x<b.x?a:b,end=a.x<b.x?b:a;
  const floorAt=(x:number)=>{
    const t=(x-left)/dx;return Math.round(start.y+(end.y-start.y)*t+bend*(1-Math.abs(2*t-1)));
  };
  const middle=floorAt(left+dx/2),top=Math.min(a.y,b.y,middle),bottom=Math.max(a.y,b.y,middle);
  const box={x:left,y:top-27,width:dx+1,height:bottom-top+34};
  if(box.y<48||box.y+box.height>w.height-48)return;
  const nearby=reservations.filter(r=>overlap(box,r));
  const edits: {x:number;y:number;m:number}[]=[];
  let unsupported=0;
  for(let x=left;x<=right;x++){
    const floor=floorAt(x);
    // Leave the two bearing lips of the existing stances untouched. Actual traversal is revalidated.
    if(x-left<3||right-x<3)continue;
    if(nearby.some(r=>overlap({x,y:floor-26,width:1,height:32},r)))return;
    const bearing=hard(w.mat[(floor+6)*w.width+x]);
    unsupported=bearing?0:unsupported+1;
    if(dx>208&&unsupported>30)return;
    for(let y=floor-26;y<floor+6;y++){
      const k=y*w.width+x,m=w.mat[k],to=y<floor?AIR:hard(m)?m:STONE;
      if(to===m)continue;
      if(!plain(m) || w.isBedrock(x,y) || (w.flags[k]&(FOUNDATION|CRACKED)))return;
      edits.push({x,y,m:to});
    }
  }
  if(!edits.length)return;
  // Avoid isolated beams: each new ramp meets both real support ledges.
  for(const p of [a,b])if(!hard(w.mat[p.y*w.width+p.x]))return;
  for(const e of edits)w.set(e.x,e.y,e.m);
  return {...box,kind:'ramp',from:a,to:b};
}

/** A short anchored landing inside an existing shaft. There is no floor across the entire shaft: the
 * player can walk off the lip; a failed landing placement never excavates a reservoir or machine. */
function shelf(w:GridWorld,p:WalkPoint,side:number,protect:readonly Rect[]):JourneyPiece|undefined{
  const y=p.y;
  if(y<80 || y>=w.height-55)return;
  for(let distance=22;distance<=96;distance++){
    const wall=p.x+distance*side;
    if(wall<42 || wall>w.width-42)break;
    const solid=(x:number,j:number)=>hard(w.mat[j*w.width+x]);
    if(!solid(wall,y) || !solid(wall,y+5))continue;
    const width=Math.min(70,distance-5),x=side>0?wall-width:wall+1;
    const box={x,y:y-26,width,height:32};
    if(protect.some(r=>overlap(box,r)))continue;
    const edits:{x:number;y:number;m:number}[]=[];
    let clear=true;
    for(let j=y-26;j<y+6&&clear;j++)for(let i=x;i<x+width;i++){
      const k=j*w.width+i,m=w.mat[k],to=j<y?AIR:hard(m)?m:STONE;
      if(to===m)continue;
      if(!plain(m) || w.isBedrock(i,j) || (w.flags[k]&(FOUNDATION|CRACKED))){clear=false;break;}
      edits.push({x:i,y:j,m:to});
    }
    if(!clear || !edits.length)continue;
    for(const e of edits)w.set(e.x,e.y,e.m);
    return {...box,kind:'ledge',from:{x:x+4,y},to:{x:x+width-4,y}};
  }
}

/** A new forward descent at the end of an otherwise dead-end opening. Short side landings
 * split the drop; no old emitter or authored gate may be cut. This is a genuine terrain shortcut. */
function descent(w:GridWorld,a:WalkPoint,b:WalkPoint,dir:number,protect:readonly Rect[]):JourneyPiece|undefined{
  const topX=a.x+dir*20,half=17,dy=b.y-a.y;
  if(dy<44||dy>240||Math.abs(b.x-topX)>96)return;
  const box={x:Math.min(topX,b.x)-half-2,y:a.y-19,width:Math.abs(b.x-topX)+2*half+5,height:dy+19};
  if(box.x<33||box.x+box.width>=w.width-33||box.y<48||box.y+box.height>w.height-48||
      protect.some(r=>overlap(box,r)))return;
  const edits=new Map<number,number>();
  const change=(x:number,y:number,to:number)=>{
    const k=y*w.width+x,m=w.mat[k];
    if(m===to){edits.delete(k);return true;}
    if(!plain(m)||w.isBedrock(x,y)||(w.flags[k]&(FOUNDATION|CRACKED)))return false;
    edits.set(k,to);return true;
  };
  const center=(y:number)=>Math.round(topX+(b.x-topX)*Math.max(0,y-a.y)/dy);
  for(let y=a.y-19;y<b.y;y++)for(let x=center(y)-half;x<=center(y)+half;x++)
    if(!change(x,y,AIR))return;
  let landings=0;
  for(let y=a.y+36,n=0;y<b.y-17;y+=36,n++){
    const x=center(y),side=n%2?1:-1,wall=x+side*(half+1);
    // Leave the opposite half open and require a physical rock connection.
    if(!hard(w.mat[y*w.width+wall])||!hard(w.mat[(y+4)*w.width+wall]))continue;
    const left=side>0?x+1:x-half,right=side>0?x+half:x-1;
    for(let j=y;j<y+5;j++)for(let i=left;i<=right;i++)if(!change(i,j,STONE))return;
    landings++;
  }
  if(!landings&&dy>75)return;
  if(!hard(w.mat[b.y*w.width+b.x]))return;
  for(const [k,m] of edits)w.set(k%w.width,Math.floor(k/w.width),m);
  return {...box,kind:'descent',from:a,to:b};
}

/** Comfort pass on certified stances. Starts with a forward escape from the tutorial promenade,
 * then smooths modest grade changes and breaks excessive falls with real side ledges. */
export function dressJourney(w: GridWorld,d: TowerLayout,positions:readonly WalkPoint[],walk:readonly WalkPoint[]) {
  const protect=reservations(d),built:JourneyPiece[]=[];
  const add=(r:JourneyPiece|undefined)=>{if(r){built.push(r);protect.push(r);}return !!r;};
  if(d.depth===1){
    const dir=d.openingDirection??1;
    const a=positions.find(p=>p.x===d.spawn.x+dir*160 && p.y===d.spawn.y+12+(d.openingDrop??0));
    if(a){
      const candidates=positions.filter(p=>(p.x-a.x)*dir>=48 && (p.x-a.x)*dir<=320 && p.y-a.y>=18 &&
        p.y-a.y<=Math.abs(p.x-a.x)*.9).sort((p,q)=>distance(p,{x:a.x+dir*136,y:a.y+72})-
        distance(q,{x:a.x+dir*136,y:a.y+72}) || p.x-q.x || p.y-q.y);
      const opening=walk.findIndex(p=>p.x===d.spawn.x+dir*128&&p.y===a.y);
      const returns=opening>=0&&walk.slice(opening+1).some(p=>(p.x-d.spawn.x)*dir<35&&p.y<a.y+60);
      let connected=false;
      if(returns){
        const downstream=walk.slice(opening+1).filter(p=>p.y-a.y>=44&&p.y-a.y<=240&&
          Math.abs(p.x-(a.x+dir*20))<=96).sort((p,q)=>Math.abs(p.y-a.y-112)-Math.abs(q.y-a.y-112));
        for(const b of downstream)if(add(descent(w,a,b,dir,protect))){connected=true;break;}
      }
      if(!connected)for(const b of candidates)if(add(ramp(w,a,b,protect)))break;
    }
  }
  for(let i=1;i<walk.length;i++){
    const a=walk[i-1],b=walk[i],dy=b.y-a.y;
    if(Math.abs(dy)>6 && Math.abs(dy)<=57)add(ramp(w,a,b,protect));
    if(dy< -40){
      const lower=positions.filter(p=>Math.abs(p.y-a.y)<=6&&Math.abs(p.x-a.x)<=94);
      const upper=positions.filter(p=>Math.abs(p.y-b.y)<=6&&Math.abs(p.x-b.x)<=94);
      const options=lower.flatMap(p=>upper.filter(q=>Math.abs(p.x-q.x)>=Math.abs(p.y-q.y)*1.25&&
        Math.abs(p.x-q.x)<210).map(q=>({p,q,cost:distance(p,a)+distance(q,b)})));
      options.sort((u,v)=>u.cost-v.cost);
      for(const {p,q} of options.slice(0,36))if(add(ramp(w,p,q,protect)))break;
    }
    if(dy<=58)continue;
    for(let y=a.y+40,index=0;y<b.y-17;y+=40,index++){
      const x=Math.round(a.x+(b.x-a.x)*(y-a.y)/dy),side=index%2?1:-1;
      add(shelf(w,{x,y},side,protect)??shelf(w,{x,y},-side,protect));
    }
  }
  return built;
}

/** When an otherwise valid floor has no rejoining alternative, join an underused reachable shelf
 * to a later mainline stance by a short real grade. The caller must revalidate BOTH routes. */
export function connectUnusedGallery(w:GridWorld,d:TowerLayout,poses:readonly WalkPoint[],main:readonly WalkPoint[]){
  const protect=reservations(d),candidates:{a:WalkPoint;b:WalkPoint;score:number}[]=[];
  for(const a of poses){
    const side=journeyPosition(main,{x:a.x,y:a.y-6});
    if(side.offset<58||side.offset>180||distance(a,d.spawn)<180)continue;
    for(let i=side.index+2;i<main.length-1;i++){
      const b=main[i],dx=Math.abs(a.x-b.x),dy=Math.abs(a.y-b.y);
      if(dx<32||dx>208||dy>dx*.85||distance(b,d.exit)<80)continue;
      candidates.push({a,b,score:Math.abs(side.offset-100)+Math.abs(dx-100)*.3+dy*.5});
    }
  }
  candidates.sort((a,b)=>a.score-b.score||a.a.y-b.a.y||a.a.x-b.a.x);
  for(const {a,b} of candidates.slice(0,100)){
    const result=ramp(w,a,b,protect);
    if(result)return result;
  }
}

/** Tie one large orphaned ordinary gallery into the existing physical network. Don't breach deliberate
 * optical locks, sealed chambers or engineered reservoirs to manufacture a fake route. */
export function connectOrphanGallery(w:GridWorld,d:TowerLayout,reachable:readonly WalkPoint[],
  orphaned:readonly WalkPoint[],main:readonly WalkPoint[]){
  if(d.biomeId==='CRYSTAL_HALL'||!orphaned.length)return;
  const protect=reservations(d),bins=new Map<string,WalkPoint[]>();
  for(const p of orphaned){
    if(p.x<60||p.y<80||p.x>w.width-60||p.y>w.height-60||(d.secretWall&&distance(p,d.secretWall)<130)||
        journeyPosition(main,{x:p.x,y:p.y-6}).offset<120)continue;
    const k=`${Math.floor(p.x/192)}:${Math.floor(p.y/160)}`,bin=bins.get(k);
    if(bin)bin.push(p);else bins.set(k,[p]);
  }
  const rooms=[...bins.values()].filter(v=>v.length>=6).sort((a,b)=>
    b.length-a.length+Math.min(18,journeyPosition(main,{x:b[0].x,y:b[0].y-6}).offset*.025)-
    Math.min(18,journeyPosition(main,{x:a[0].x,y:a[0].y-6}).offset*.025));
  for(const room of rooms.slice(0,9)){
    const candidates:{a:WalkPoint;b:WalkPoint;score:number}[]=[];
    for(const b of room)for(const a of reachable){
      const dx=Math.abs(a.x-b.x),dy=Math.abs(a.y-b.y);
      if(dx<32||dx>368||dy>dx*.65||distance(a,d.spawn)<135)continue;
      candidates.push({a,b,score:dx+dy*1.6});
    }
    candidates.sort((a,b)=>a.score-b.score);
    for(const {a,b} of candidates.slice(0,90)){
      const q=ramp(w,a,b,protect);if(q)return q;
    }
  }
}

export function connectFarReturn(w:GridWorld,d:TowerLayout,poses:readonly WalkPoint[],main:readonly WalkPoint[],
  explored:readonly WalkPoint[]=[]){
  if(!d.landmark)return;
  const protect=reservations(d),candidates:{a:WalkPoint;b:WalkPoint;score:number}[]=[];
  const r=d.landmark;
  for(const a of poses){
    const side=journeyPosition(main,{x:a.x,y:a.y-6});
    if(side.offset<125||a.y<r.y+r.height*.56||a.x<r.x+r.width*.65||
        distance(a,d.secretWall??d.exit)<110||explored.some(q=>distance(a,q)<110))continue;
    for(let i=Math.floor(main.length*.48);i<main.length-1;i++){
      const b=main[i],dx=Math.abs(a.x-b.x),dy=Math.abs(a.y-b.y);
      if(dx<64||dx>520||dy>dx*.7||distance(b,d.exit)<42)continue;
      candidates.push({a,b,score:dx+dy*1.25-Math.min(250,side.offset)*.65});
    }
  }
  candidates.sort((a,b)=>a.score-b.score);
  for(const {a,b} of candidates.slice(0,100))for(const bend of [0,24,-24,48,-48,72,-72]){
    const result=ramp(w,a,b,protect,bend);if(result)return result;
  }
}
