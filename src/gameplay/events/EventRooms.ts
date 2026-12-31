import { reinforceEncounters } from '../EncounterReinforcements';
import { furnishSparseRoute } from './RegionalFallback';
import { installRegionalFieldwork } from './RegionalFieldwork';
import { expanded, mountExpanded } from './ExpandedEvents';
import * as M from '../../core/materials';
import type { DungeonLab } from '../DungeonLab';
import type { TowerLayout } from '../TowerGen';
import { hash } from '../RewardDealer';
import { eventDeck, makeEvent, type EventSite } from './RandomEventRegistry';

type Point = { x: number; y: number };

// Keep generation-only navigation out of PHS3. Optional devices must not block a swept jump.
type Sweep={left:number;right:number;top:number;bottom:number};
const routes=new WeakMap<TowerLayout,{poses:readonly Point[];path:Sweep[]}>();
export function markEventRoute(t:TowerLayout,poses:readonly Point[],walk:readonly Point[]) {
  // Falls can start anywhere along a ledge. Keep the full horizontal and vertical sweep clear.
  const paths=[walk,...(t.escapeTrail?[t.escapeTrail.path]:[]),...(t.journeyBranches??[]).map(b=>b.path),
    ...(t.regionalJourneys??[]).flatMap(b=>[b.path,b.returnPath])];
  const path=paths.flatMap(walk=>walk.map((b,i)=>{
    const a=walk[i-1]??b;
    return {left:Math.min(a.x,b.x)-20,right:Math.max(a.x,b.x)+20,
      top:Math.min(a.y,b.y)-48,bottom:Math.max(a.y,b.y)+18};
  }));
  routes.set(t,{poses,path});
}

/** Find a real air pocket with a walkable sill. Never excavate a new opening into a seal. */
export function alcove(d: DungeonLab, targets: Point[], excluded: Point[], halfWidth: number, height: number,
  local=false) {
  const w = d.sim.world, stride = w.width;
  const route=d.tower && routes.get(d.tower);
  const free = (x: number, y: number) => {
    if (x < halfWidth + 4 || x >= stride - halfWidth - 4 || y < height + 5 || y >= w.height - 3) return false;
    const m = w.mat[y * stride + x];
    if (!m || M.phase[m] !== M.SOLID || w.mat[(y - 1) * stride + x]) return false;
    if(route?.path.some(b=>x>=b.left && x<=b.right && y>=b.top && y<=b.bottom)) return false;
    if (excluded.some(a => Math.abs(a.x - x) < 38 && Math.abs(a.y - y) < 29)) return false;
    for (let a = x - halfWidth; a <= x + halfWidth; a++) {
      for (let b = y - 1; b >= y - height; b--) if (w.mat[b * stride + a]) return false;
    }
    return !route || route.poses.some(b=>Math.abs(x-b.x)<18 && Math.abs(y-b.y)<11);
  };
  if(local){
    if(!route)return;
    const spots=route.poses.filter(p=>targets.some(a=>Math.abs(p.x-a.x)<61&&Math.abs(p.y-a.y)<22));
    for(const a of targets)for(const p of spots){
      if(Math.abs(p.x-a.x)>58||Math.abs(p.y-a.y)>16)continue;
      // Stand at the side of the installation. Keep the 6x12 actor clear and able to reach it.
      for(const dx of [-16,16])if(free(p.x+dx,p.y)){
        let open=true;
        for(let x=Math.min(p.x,p.x+dx)-3;x<=Math.max(p.x,p.x+dx)+3&&open;x++)
          for(let y=p.y-13;y<p.y;y++)if(w.mat[y*stride+x]!==M.AIR){open=false;break;}
        if(open)return {x:p.x+dx,y:p.y,approach:{x:p.x,y:p.y}};
      }
    }
    return;
  }
  for (const at of targets) {
    const x = Math.floor(at.x), y = Math.floor(at.y);
    for (let dist = 0; dist <= 66; dist += 3) for (const dx of [dist, -dist]) {
      for (let b = y - 6; b <= y + 46; b++) if (free(x + dx, b)) return {x: x + dx, y: b};
    }
  }
  if(route) for(const p of route.poses) if(free(p.x,p.y))return {x:p.x,y:p.y};
}

export function mountEvent(d: DungeonLab, q: EventSite) {
  const w = d.sim.world;
  const bar = (l: number, r: number, b: number, t: number, m: number) => {
    for (let i = l; i <= r; i++) for (let j = b; j <= t; j++) w.set(q.x + i, q.y - j, m, true);
  };
  bar(-9, 9, 1, 1, M.CERAMIC);
  if(expanded(q)) return mountExpanded(q,bar);
  switch (q.id) {
    case 'trapped_miner':
      bar(0, 6, 2, 5, M.ROCK);
      bar(1, 5, 6, 6, M.METAL);
      break;
    case 'hydrostatic_scale':
    case 'electrolysis_fountain': {
      const scale = q.id === 'hydrostatic_scale';
      for (const x of [-8, 0, 8]) bar(x, x, !x && scale ? 3 : 2, 6, x > 0 ? M.COPPER : M.METAL);
      if (scale) {
        bar(9, 13, 2, 5, M.CERAMIC);
        bar(10, 12, 2, 4, M.AIR);
        bar(9, 9, 2, 5, M.METAL);
      } else {
        bar(-4, 4, 10, 10, M.GLASS);
        for (const x of [-4, 4]) bar(x, x, 7, 9, M.GLASS);
      }
      break;
    }
    case 'acid_trapped_smuggler':
      for (const x of [-7, 7]) bar(x, x, 2, 4, M.CERAMIC);
      bar(-6, 6, 2, 2, M.ACID);
      bar(-1, 1, 3, 3, M.ACID_GAS);
      break;
    case 'unpowered_drone':
    case 'magnetic_roulette':
      bar(-1, 1, 2, 5, M.COPPER);
      break;
    default:
      for (const x of [-6, 6]) bar(x, x, 2, 3, M.CERAMIC);
  }
}

export function seedEvents(d: DungeonLab, t: TowerLayout, anchors: Point[]) {
  const r = d.run, out = r.expedition.events;
  const taken=[...t.chests,t.exit,...t.enemies,...(t.entities??[]),...anchors,
    ...(t.escapeTrail?[t.escapeTrail.portal]:[])];
  for (let i = -4; i <= 5; i++) taken.push({x: t.spawn.x + 32 * i, y: t.spawn.y});
  const road=t.journey??t.grammar?.route?.map(q=>({x:q.x*16+8,y:q.y*16+8}))??[];
  const rooms = t.rooms.map(q => ({x: q.x + q.width / 2, y: q.y + q.height - 16}));
  const side=[...(t.escapeTrail?.reward?[t.escapeTrail.reward]:[]),...(t.journeyBranches??[]).map(q=>q.reward??q.cache),
    ...(t.regionalJourneys??[]).map(q=>q.reward??q.cache),
    ...anchors.map(q=>({x:q.x+(q.x>t.spawn.x?-48:48),y:q.y}))];
  const seen=r.expedition.seen??=[];
  for (const id of eventDeck(r.seed,r.floor,r.expedition.glass,seen,t.biomeId)) {
    const roll = hash(r.seed + '/' + r.floor + '/' + id);
    const offset = roll % Math.max(1, road.length);
    const near = [...side, ...road.slice(offset), ...road.slice(0, offset), ...rooms, ...t.enemies];
    if (t.cathedral) near.unshift({x: 319, y: 315}, {x: 1240, y: 315});
    const pt = alcove(d, near, taken, 14, 25) ?? alcove(d, near, taken, 14, 17);
    if (!pt) continue;
    const event = makeEvent(id, pt.x, pt.y, roll);
    mountEvent(d, event);
    out.push(event);seen.push(id);
    taken.push(pt);
  }
}
export function seedRegional(d:DungeonLab,t:TowerLayout,anchors:Point[]){
  const blocked=[...t.chests,t.spawn,t.exit,...t.enemies,...t.entities??[],...anchors,
    ...(t.escapeTrail?[t.escapeTrail.portal]:[])];
  installRegionalFieldwork(d,t,blocked,(near,away)=>alcove(d,near,away,14,17,true),q=>mountEvent(d,q),anchors);
  furnishSparseRoute(d,t,routes.get(t)?.poses??[],blocked,anchors);
  // These are now the real installed facilities, including the safely placed key and its lock.
  // Preserve their material raster and safe braking approaches instead of moving them for enemies.
  const sites=d.run.expedition;
  const safe=[...anchors,...sites.storySites,...sites.events].map(p=>({...p,radius:38}));
  for(const q of sites.events)if(q.field){
    safe.push({...q.field.approach,radius:q.id==='gallery_key'?64:38});
    if(q.field.lock)safe.push({...q.field.lock,radius:64});
  }
  reinforceEncounters(d.sim.world,t,routes.get(t)?.poses??[],safe);
}
