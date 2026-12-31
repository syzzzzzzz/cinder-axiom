import { insideLandmark } from './RouteSearch';
import { journeyPosition } from './JourneyProgress';
import type { GridWorld } from '../core/GridWorld';
import { ACID, ACID_GAS, AIR, ETHER, FIRE, LAVA, SOLID, SPARK, STONE, phase } from '../core/materials';
import { BIOMES } from './Biomes';
import { enemyStats } from './EnemyBody';
import type { TowerLayout } from './TowerGen';
import type { InstalledRoom } from './GrammarBlueprints';
import type { EnemyKind, EnemySpawn } from './WorldGen';
import { layTrail } from './TrailLights';

type Point = { x: number; y: number };
type Site = Point & { guards: EnemySpawn[]; vessel: Point; distance: number };
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const patrol = [112, 128, 144];

/** Orient and slope the entry only when the actual settled raster has no wet or fragile machine pocket.
 * Do not turn a natural reservoir into a corridor to make the opening easier. */
export function selectOpening(w:GridWorld,tower:TowerLayout){
  const p=tower.spawn,proposed=tower.openingDirection??1,drop=tower.openingDrop??0;
  for(const [dir,delta] of [[proposed,drop],[proposed,0],[1,drop],[1,0]] as const){
    let clear=true;
    for(let i=34;i<=165&&clear;i++){
      const x=p.x+i*dir,bed=p.y+12+Math.round(delta*Math.max(0,Math.min(1,(i-70)/34)));
      if(x<33||x>=w.width-33){clear=false;break;}
      for(let y=bed-34;y<bed+4;y++){
        const m=w.mat[y*w.width+x];
        if(m!==AIR&&phase[m]!==SOLID){clear=false;break;}
      }
    }
    if(clear){tower.openingDirection=dir;tower.openingDrop=delta;return true;}
  }
  return false;
}

/** The scouts' approach belongs to the physical draft. Cut it BEFORE validation, never after.
 * Only repair missing bearings. The end of this short landing remains open to the first shaft. */
export function cutOpeningWalk(w: GridWorld, tower: TowerLayout, room?: InstalledRoom) {
  const p=tower.spawn,foot=p.y+12,dir=tower.openingDirection??1;
  const end=p.x+dir*165,start=p.x+dir*34,left=Math.min(start,end),right=Math.max(start,end);
  const drop=tower.openingDrop??0;
  const bounds={x:left,y:foot-34,width:right-left+1,height:38+drop};
  const authored = (x: number, y: number) => room && x >= (room.x+1)*16 && x < (room.x+room.width-1)*16 &&
    y >= (room.y+1)*16 && y < (room.y+room.height-1)*16;
  for (let x = left; x <= right; x++) {
    // Leave the practice target on the flat lobby, then descend steadily into the first encounter terrace.
    const grade=Math.max(0,Math.min(1,((x-p.x)*dir-70)/34)),bed=foot+Math.round(drop*grade);
    for (let y=bed-34;y<bed;y++) {
      const m=w.mat[y*w.width+x];
      if(m!==AIR && phase[m]===SOLID && !authored(x,y)) w.set(x,y,AIR);
    }
    for(let y=bed;y<bed+4;y++){
      const m = w.mat[y * w.width + x];
      if ((m===AIR||m===SPARK)&&!authored(x,y)) w.set(x,y,STONE);
    }
  }
  tower.oneWayPlatforms = tower.oneWayPlatforms?.filter(q => {
    for (let x = q.x; x < q.x + q.width; x++) if (w.mat[q.y * w.width + x] !== AIR) return true;
    return false;
  });
  tower.entities = tower.entities?.filter(q => q.kind === 'E' || authored(q.x, q.y) ||
    !(q.x >= Math.min(p.x,end) && q.x <= Math.max(p.x,end) && q.y >= bounds.y - 15 && q.y <= foot + drop + 8));
  return bounds;
}

function berth(w: GridWorld, p: Point, width: number, height: number) {
  const left = p.x - (width >> 1);
  for (let x = left; x < left + width; x++) {
    const m = w.mat[p.y * w.width + x];
    if (phase[m] !== SOLID || m === AIR || m === SPARK) return false;
    for (let y = p.y - height; y < p.y; y++) {
      if (w.mat[y * w.width + x] !== AIR) return false;
    }
  }
  return true;
}

function safe(w: GridWorld, p: Point) {
  if (!berth(w, p, 9, 12)) return false;
  for (let y = p.y - 15; y < p.y; y++) for (let x = p.x - 10; x <= p.x + 10; x++) {
    const m = w.mat[y * w.width + x];
    if (m === ACID || m === ACID_GAS || m === FIRE || m === LAVA || m === ETHER) return false;
  }
  return true;
}

function guard(p: Point, kind: EnemyKind, encounter: number, elite = false): EnemySpawn {
  const [width, height] = enemyStats[kind], size = elite ? 2 : 0;
  return { x: p.x - ((width + size) >> 1), y: p.y - height - size, kind, encounter, ...(elite && { elite }) };
}

/** Select from verified route poses without flattening or reserving new terrain. */
export function placeDeepWorkshop(w: GridWorld, tower: TowerLayout, path: readonly Point[]) {
  if (tower.depth <= 1 || !path.length) return;
  const mid = Math.floor(path.length * .52);
  const blocked = [...tower.enemies, ...tower.entities ?? [], ...tower.chests, tower.exit];
  for (let offset = 0; offset <= Math.ceil(path.length * .22); offset++) {
    for (const k of [mid - offset, mid + offset]) {
      const p = path[k];
      if (!p || !safe(w, p) || blocked.some(q => dist(p, q) < 40)) continue;
      tower.riggingStation = { x: p.x, y: p.y - 6 };
      return;
    }
  }
}

/** D2–3: one guard on an existing reachable landing if no elite rolled. Never cut the map
 * or retry a seed to force an encounter. Check the final raster after pressure fixtures. */
export function placeRouteElite(w: GridWorld, tower: TowerLayout, walk: readonly Point[], poses: readonly Point[]) {
  if (!tower.grammar || tower.depth < 2 || tower.depth > 3 || tower.enemies.some(e => e.elite)) return;
  const blocked: Point[] = [...tower.enemies, ...tower.entities ?? [], ...tower.chests,
    ...tower.biomeDevices ?? []];
  const pair = BIOMES[tower.biomeId].enemies;
  const tryAt = (p: Point) => {
    if (dist(p, tower.spawn) < 180 || dist(p, tower.exit) < 96 ||
        tower.riggingStation && dist(p, tower.riggingStation) < 96 ||
        blocked.some(q => (q.x - p.x) ** 2 + (q.y - p.y) ** 2 < 40 ** 2) || !safe(w, p)) return false;
    for (let k = 0; k < pair.length; k++) {
      const kind = pair[(k + tower.depth) % pair.length];
      const [width, height] = enemyStats[kind];
      if (!berth(w, p, width + 2, height + 2)) continue;
      const x = p.x - ((width + 2) >> 1), y = p.y - height - 2;
      tower.enemies.push({ kind, x, y, elite: true });
      tower.entities?.push({ kind: 'E', x, y });
      return true;
    }
    return false;
  };
  const mid = Math.round(walk.length * .4);
  for (let i = 0; i < walk.length; i++) {
    if (walk[mid + i] && tryAt(walk[mid + i])) return;
    if (i && walk[mid - i] && tryAt(walk[mid - i])) return;
  }
  // The jet route can consist entirely of narrow lips. Only search nearby reachable
  // poses at eight main-route samples, never traverse the full poses × walk product.
  for (const u of [.4, .6, .3, .7, .2, .8, .5, .9]) {
    const q = walk[Math.floor(walk.length * u)];
    if (!q) continue;
    for (const p of poses) {
      if ((p.x - q.x) ** 2 + (p.y - q.y) ** 2 <= 120 ** 2 && tryAt(p)) return;
    }
  }
}

function flank(w: GridWorld, a: Point, b: Point) {
  if (Math.abs(a.y - b.y) > 3 || Math.abs(a.x - b.x) > 48) return false;
  for (let x = Math.min(a.x, b.x); x <= Math.max(a.x, b.x); x++)
    for (let y = Math.min(a.y, b.y) - 11; y < Math.min(a.y, b.y); y++)
      if (w.mat[y * w.width + x] !== AIR) return false;
  return true;
}

/** A pack and its real breakable vessel share unobstructed floor space. Reachability is
 * measured on final 6×12 body poses including vault masonry, not guessed from room centres. */
function pickSite(w: GridWorld, positions: readonly Point[], path: readonly Point[], prior: Site[], fraction: number,
  pair: readonly EnemyKind[], index: number, firstHour=true,preferred?:TowerLayout['landmark']) {
  const travel: number[] = [0];
  for (let i = 1; i < path.length; i++) travel[i] = travel[i-1] + dist(path[i-1], path[i]);
  const end = travel[travel.length - 1];
  const desired = Math.min(fraction * end, firstHour && index === 1 ? 305 : Infinity);
  let choice: Site | undefined, best = Infinity;
  for (const p of positions) {
    if (prior.some(a => dist(a, p) < 128) || dist(p, path[0]) < 175) continue;
    let near = Infinity, at = 0;
    for (let i = 0; i < path.length; i++) {
      const d = dist(p, path[i]);
      if (d < near) { near = d; at = travel[i]; }
    }
    // A chain of encounter rooms should advance along the same expedition, not point back up a shaft.
    if(at < prior[prior.length-1].distance+64 || near>100 || p.y<prior[prior.length-1].y-34)continue;
    if(fraction>=.8 && at<end*.64)continue;
    const score = near * 2.8 + Math.abs(at - desired) -
      (preferred&&insideLandmark(p,preferred,.12)?220:0) +
      (firstHour && index === 1 ? dist(p, prior[0]) * .35 + Math.abs(p.y - prior[0].y) * .32 : 0);
    if (score >= best) continue;
    const lanes = positions.filter(q => flank(w, p, q))
      .sort((u,v) => dist(p, u) - dist(p, v));
    const guards: EnemySpawn[] = [];
    for (const q of lanes) {
      const kind = pair[guards.length % pair.length], [width, height] = enemyStats[kind];
      const elite = index === 2 && !guards.length, size = elite ? 2 : 0;
      if (!berth(w, q, width + size, height + size)) continue;
      guards.push(guard(q, kind, index, elite));
      if (guards.length === 3) break;
    }
    if (guards.length < 3 || lanes.length < 4) continue;
    const vessel = lanes.find(q => !guards.some(g => Math.abs(g.x + (enemyStats[g.kind][0] >> 1) - q.x) < 12));
    if (!vessel) continue;
    choice = { ...p, guards, vessel, distance: at };
    best = score;
  }
  return choice;
}

export function stageEncounters(w: GridWorld, tower: TowerLayout, poses: readonly Point[], path: readonly Point[],
  local: readonly [EnemyKind, EnemyKind]) {
  if (path.length < 2) return false;
  const p=tower.spawn,foot=p.y+12+(tower.openingDrop??0);
  const dir=tower.openingDirection??1;
  const opening=patrol.map(dx=>({x:p.x+dir*dx,y:foot}));
  const cask={x:p.x+dir*158,y:foot};
  if (opening.some(q => !poses.some(r => r.x === q.x && r.y === q.y) || !berth(w, q, 12, 13)) ||
      !berth(w, cask, 9, 11)) return false;
  const sites: Site[] = [{
    ...opening[1], guards: opening.map((q, i) => guard(q, i ? local[i - 1] : 'OIL_SLIME', 0)),
    vessel: cask, distance: 128,
  }];
  const reserved = [...tower.chests, ...tower.entities ?? [], tower.exit];
  const candidates = poses.filter(q => safe(w, q) && !reserved.some(r => dist(q, r) < 24));
  for (const fraction of [.32, .55, .83]) {
    // Keep the oil lesson at spawn. The next landing introduces a local physical weakness.
    const group = sites.length === 1 ? [local[1], BIOMES[tower.biomeId].enemies[2], local[0]] :
      sites.length === 2 ? BIOMES[tower.biomeId].enemies.slice(2) : local;
    const site = pickSite(w,candidates,path,sites,fraction,group,sites.length,true,
      fraction>=.55?tower.landmark:undefined);
    if (site) sites.push(site);
  }
  if(sites.length===3){
    const total=path.slice(1).reduce((sum,q,i)=>sum+dist(q,path[i]),0);
    if(sites[2].distance<total*.64){
      const final=pickSite(w,candidates,path,sites.slice(0,2),.83,BIOMES[tower.biomeId].enemies.slice(2),2,
        true,tower.landmark);
      if(final)sites[2]=final;
    }
  }
  if (sites.length < 3) return false;
  tower.encounters = sites.map(s => ({ x: s.x, y: s.y - 6 }));
  let travelled=0;
  const pathPoint = path.find((q,i) => {
    if(i)travelled+=dist(path[i-1],q);
    return travelled>=150 && travelled<=Math.max(360,sites[1].distance) && safe(w,q) &&
      sites.every(site => dist(site,q)>=44) && q.y>=p.y-12;
  });
  if (pathPoint) tower.riggingStation = { x: pathPoint.x, y: pathPoint.y - 6 };
  stockSites(tower,sites);
  layTrail(w,tower,path);
  return true;
}

function stockSites(tower:TowerLayout,sites:readonly Site[]){
  const entities=tower.entities??=[];
  // Far sentries enter the simulation first, leaving the starter pairing in the established order.
  for (let n = sites.length - 1; n >= 0; n--) {
    const site = sites[n];
    tower.enemies.push(...site.guards);
    for (const g of site.guards) entities.push({ x: g.x, y: g.y, kind: 'E' });
    const mixType = tower.biomeId === 'FLOODED' || n === 0 ? 'CRYO_WATER' : 'ETHER_OIL';
    entities.push({ x: site.vessel.x, y: site.vessel.y - 6, kind: 'K', mixType });
  }
}

/** Mid-game encounters follow the expedition too: local scouts, interactive counterplay, then a late elite.
 * Retain authored blueprint/mechanism sentries; this pass replaces only the anonymous scattered guards. */
export function stageDeeperEncounters(w:GridWorld,tower:TowerLayout,poses:readonly Point[],path:readonly Point[]){
  if(path.length<2)return false;
  const start:Site={...tower.spawn,guards:[],vessel:tower.spawn,distance:0};
  const reserved=[...tower.chests,...tower.entities??[],...tower.enemies,tower.exit];
  const candidates=poses.filter(q=>safe(w,q)&&!reserved.some(p=>dist(p,q)<30));
  const pair=BIOMES[tower.biomeId].enemies,sites:Site[]=[];
  for(const fraction of [.24,.52,.82]){
    const index=sites.length,group=index===0?pair.slice(0,2):index===1?pair.slice(2):pair;
    const q=pickSite(w,candidates,path,[start,...sites],fraction,group,index,false);
    if(q)sites.push(q);
  }
  if(sites.length<2)return false;
  tower.encounters=sites.map(q=>({x:q.x,y:q.y-6}));
  stockSites(tower,sites);
  layTrail(w,tower,path);
  return true;
}

/** A distant reward gallery earns an ecological guard, not a corridor full of filler mobs. */
export function placeRegionalPatrols(w:GridWorld,tower:TowerLayout){
  const main=tower.journey??[],blocked=[tower.spawn,tower.exit,...tower.enemies,...tower.chests,
    ...tower.entities??[],...tower.biomeDevices??[]];
  const kinds=BIOMES[tower.biomeId].enemies.slice(2);
  let count=0;
  for(const area of tower.regionalJourneys??[]){
    if(count>=3||!area.reward)continue;
    const kind=kinds[count%kinds.length],[width,height]=enemyStats[kind];
    const found=area.path.find(p=>dist(p,area.cache)>32&&dist(p,area.cache)<130&&
      journeyPosition(main,{x:p.x,y:p.y-6}).offset>112&&dist(p,tower.spawn)>240&&
      !blocked.some(q=>dist(p,q)<42)&&safe(w,p)&&berth(w,p,width,height));
    if(!found)continue;
    const g=guard(found,kind,-1);const spawn={x:g.x,y:g.y,kind:g.kind};
    tower.enemies.push(spawn);tower.entities?.push({x:g.x,y:g.y,kind:'E'});blocked.push(spawn);count++;
  }
}
