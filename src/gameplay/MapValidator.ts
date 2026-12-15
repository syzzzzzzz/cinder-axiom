import { measurePacing,passesPacing,type Pacing } from './MapPacing';
import { enemyStats } from './EnemyBody';
import { exitLanding, spawnRunway } from './DungeonLandings';
import type { EnemyKind } from './WorldGen';
import type { GridWorld } from '../core/GridWorld';
import { ACID, ACID_GAS, AIR, ETHER, LAVA, LIQUID, POWDER, PRISM_CRYSTAL, CRYSTAL, SOLID, SPARK,
  STONE, WOOD, phase } from '../core/materials';

type Point = { x: number; y: number };
type Rect = Point & { width: number; height: number };
type Device = Point & {kind:string; chamber?:Rect; width?:number; height?:number;
  sensorX?:number; sensorY?:number; angle?:number};
export interface MapValidationInput {
  grammar?: {route?:Point[]};
  biomeId?: string;
  landmark?: Rect;
  biomeDevices?: readonly Device[];
  spawn: Point;
  exit: Point & Partial<Rect>;
  secret: Point;
  secretWall: Rect & { side: -1 | 1 };
  breaches: readonly Rect[];
  entities: readonly (Point & { kind: string })[];
  oneWayPlatforms: readonly Rect[];
  enemies?: readonly (Point & {kind: EnemyKind; elite?: boolean})[];
}
export interface MapValidationReport {
  valid: boolean;
  pacing?:Pacing;
  pacingValid?:boolean;
  criticalPathReachable: boolean;
  spawnSafe: boolean;
  /** Omitted only for abstract point-based navigation fixtures. Live maps always supply a portal rectangle. */
  landing?: { spawn: ReturnType<typeof spawnRunway>; exitStandable: boolean };
  secretRoomSealed: boolean;
  breachClearanceValid: boolean;
  entitiesUnstuck: boolean;
  reachableStances: number;
}
const T = 16, W = 6, H = 12;
const hard = (m: number) => m !== AIR && m !== SPARK && (phase[m] === SOLID || phase[m] === POWDER);

const obstacle = Uint8Array.from({ length: 256 }, (_, m) => Number(hard(m)));

// A node is a standing 6x12 player, not an air tile. Airborne samples may NOT reset a jump or jet budget.
// Top-left AABB occupancy queries are exact against raster solids, including obstacles smaller than one tile.
class Navigator {
  readonly floors: number[][];
  readonly seen: Uint8Array;
  readonly positions: Point[] = [];
  private readonly parent: number[] = [];
  private readonly mask: Int32Array;
  private readonly boards: Uint8Array;
  private readonly stride: number;
  private readonly tops: Uint8Array;
  private readonly platformRows = new Set<number>();
  constructor(private readonly w: GridWorld, platforms: readonly Rect[], cleared: readonly Rect[] = []) {
    const { width, height, mat } = w;
    this.stride = width + 1;
    this.mask = new Int32Array(this.stride * (height + 1));
    this.boards = new Uint8Array(width * height);
    this.tops = new Uint8Array(width * height);
    for (const p of platforms) for (let y = p.y; y < p.y + p.height; y++) {
      for (let x = p.x; x < p.x + p.width; x++) {
        const i = y * width + x;
        if (mat[i] !== WOOD) continue;
        this.boards[i] = 1;
        if (y === p.y) {
          this.tops[i] = 1;
          this.platformRows.add(y);
        }
      }
    }
    // Open actuators only in this navigation graph. Never mutate the live materials to pass validation.
    for (const r of cleared) for (let y=r.y; y<r.y+r.height; y++) {
      this.boards.fill(1,y*width+r.x,y*width+r.x+r.width);
      this.tops.fill(0,y*width+r.x,y*width+r.x+r.width);
    }
    for (let y = 0, i = 0; y < height; y++) {
      let line = 0;
      for (let x = 0; x < width; x++, i++) {
        if (!this.boards[i]) line += obstacle[mat[i]];
        const q = (y + 1) * this.stride + x + 1;
        this.mask[q] = this.mask[q - this.stride] + line;
      }
    }
    this.floors = Array.from({ length: Math.floor(width / T) }, (_, col) => {
      const x = col * T + 8, land: number[] = [];
      for (let y = H; y < height; y++) {
        const s = this.stride, i = (y + 1) * s + x - 3, mask = this.mask;
        // The row above a foot must be clear. Skip interior rock before the full AABB query.
        if (mask[i-s+W] - mask[i-s] !== mask[i-2*s+W] - mask[i-2*s]) continue;
        if (!this.platformRows.has(y) && mask[i+W] - mask[i] === mask[i-s+W] - mask[i-s]) continue;
        if (!this.clear(x, y)) continue;
        for (let a = x - 3; a < x + 3; a++) {
          const i = y * width + a;
          if (this.tops[i] || (!this.boards[i] && hard(mat[i]))) { land.push(y); break; }
        }
      }
      return land;
    });
    this.seen = new Uint8Array(this.floors.length * height);
  }
  private clear(x: number, y: number) {
    const a = x - 3, b = y - H, c = a + W;
    if (a < 0 || c > this.w.width || b < 0 || y > this.w.height) return false;
    const p = this.mask, s = this.stride;
    return p[y*s+c] - p[y*s+a] - p[b*s+c] + p[b*s+a] === 0;
  }
  private segment(x: number, y: number, a: number, b: number) {
    // All axial poses swept by the 6×12 actor form one rectangle. Query the existing summed
    // area table once, starting at the first step (not the launch pose), just like the DDA below.
    if (x === a || y === b) {
      const u = x + Math.sign(a - x), v = y + Math.sign(b - y);
      const l = Math.min(u, a) - W / 2, r = Math.max(u, a) + W / 2;
      const t = Math.min(v, b) - H, bottom = Math.max(v, b);
      if (l < 0 || r > this.w.width || t < 0 || bottom > this.w.height) return false;
      const p = this.mask, j = t * this.stride, k = bottom * this.stride;
      if (p[k + r] - p[k + l] - p[j + r] + p[j + l]) return false;
      // One-way platforms reject descending crossings at the previous foot row, including
      // the launch row but not the landing row. Respect virtually opened doors in tops.
      if (b > y) for (const row of this.platformRows) {
        if (row < y || row >= b) continue;
        for (let i = l; i < r; i++) if (this.tops[row * this.w.width + i]) return false;
      }
      return true;
    }
    const n = Math.max(1, Math.abs(a - x), Math.abs(b - y));
    let prev = y;
    for (let k = 1; k <= n; k++) {
      const u = Math.round(x + (a-x)*k/n), v = Math.round(y + (b-y)*k/n);
      if (!this.clear(u,v)) return false;
      if (v > prev) for (let j = u-3; j < u+3; j++) {
        if (this.tops[prev*this.w.width+j]) return false;
      }
      prev = v;
    }
    return true;
  }
  private traverse(x: number, y: number, a: number, b: number) {
    if (Math.abs(x-a) > 4*T || y-b > 5*T) return false;
    if ((Math.abs(x-a) <= T && Math.abs(y-b) <= 3) || (x === a && b > y)) {
      if (this.segment(x,y,a,b)) return true;
    }
    // Try two movement envelopes: a natural 48px jump or a short, fuel-limited 80px climb.
    // The crest can be early or late: one-way boards can be crossed upwards, never downwards.
    for (const climb of [0, 3*T, 5*T]) {
      if (y-b > climb) continue;
      const top = Math.min(y-climb, b);
      // The final vertical descent is identical for all three crest choices.
      if (!this.segment(a,top,a,b)) continue;
      for (const fraction of [0, 0.5, 1]) {
        const mid = Math.round(x + (a-x)*fraction);
        if (this.segment(x,y,mid,top) && this.segment(mid,top,a,top)) return true;
      }
    }
    return false;
  }
  run(start: Point) {
    const enqueue = (c: number, y: number, parent = -1) => {
      const i = c*this.w.height + y;
      if (!this.seen[i]) {
        this.seen[i] = 1;
        this.parent.push(parent);
        this.positions.push({ x: c*T+8, y });
      }
    };
    const col = Math.floor(start.x/T), x = col*T+8;
    const base = Math.floor(start.y), land = this.floors[col] ?? [];
    for (const y of land) {
      if (y < base || y-base > 2*T || !this.segment(x,base,x,y)) continue;
      enqueue(col,y); break;
    }
    for (let k = 0; k < this.positions.length; k++) {
      const {x,y} = this.positions[k], c = Math.floor(x/T);
      for (let n = Math.max(0,c-4); n <= Math.min(this.floors.length-1,c+4); n++) {
        for (const d of this.floors[n]) {
          if (d < y-5*T || this.seen[n*this.w.height+d]) continue;
          if (this.traverse(x,y,n*T+8,d)) enqueue(n,d,k);
        }
      }
    }
  }
  /** Shortest traversal-count route through real swept player poses, not the design tile centroids. */
  pathTo(p: Point) {
    const path: Point[] = [];
    let i = this.positions.findIndex(q => Math.abs(q.x-p.x) <= T && Math.abs(q.y-H/2-p.y) <= T &&
      this.segment(q.x,q.y,Math.round(p.x),Math.round(p.y)+H/2));
    while (i >= 0) { path.push(this.positions[i]); i = this.parent[i]; }
    return path.reverse();
  }
  near(p: Point, range = T) {
    return this.positions.some(q => Math.abs(q.x-p.x) <= range && Math.abs(q.y-H/2-p.y) <= range &&
      this.segment(q.x,q.y,Math.round(p.x),Math.round(p.y)+H/2));
  }
}
const cell = (w: GridWorld, x: number, y: number) =>
  x < 0 || y < 0 || x >= w.width || y >= w.height ? -1 : w.mat[Math.floor(y)*w.width+Math.floor(x)];
function safe(w: GridWorld, s: Point, draft: MapValidationInput) {
  const entities = draft.entities;
  if (draft.enemies?.some(e => {
    const [width,height]=enemyStats[e.kind], extra=e.elite?2:0;
    const x=Math.max(e.x,Math.min(s.x,e.x+width+extra)),y=Math.max(e.y,Math.min(s.y,e.y+height+extra));
    return Math.hypot(x-s.x,y-s.y)<=6*T;
  })) return false;
  if (draft.biomeDevices?.some(d => d.kind==='vent' && d.chamber &&
    Math.hypot(s.x-Math.max(d.chamber.x,Math.min(s.x,d.chamber.x+d.chamber.width)),
      s.y-Math.max(d.chamber.y,Math.min(s.y,d.chamber.y+d.chamber.height)))<=6*T)) return false;
  if (entities.some(e => ['E','enemy'].includes(e.kind) && Math.hypot(e.x-s.x,e.y-s.y) <= 6*T)) return false;
  const radius = 6*T;
  for (let y = Math.max(0,Math.floor(s.y-radius)); y <= Math.min(w.height-1,s.y+radius); y++) {
    for (let x = Math.max(0,Math.floor(s.x-radius)); x <= Math.min(w.width-1,s.x+radius); x++) {
      if ((x-s.x)**2+(y-s.y)**2 > radius**2) continue;
      const m = w.mat[y*w.width+x];
      if (draft.grammar && (m===ACID_GAS || (w.depthGradient?.oxygen[y]??1)<0.26))return false;
      if (draft.grammar && phase[m]===LIQUID) {
        let depth=1;
        while(depth<H && y+depth<w.height && phase[w.mat[(y+depth)*w.width+x]]===LIQUID) depth++;
        if(depth===H)return false;
      }
      if ((m === LAVA || m === ACID || m === ETHER) && (x-s.x)**2+(y-s.y)**2 <= radius**2) return false;
    }
  }
  for (let y = Math.floor(s.y); y <= Math.min(w.height-1,s.y+2*T); y++) {
    const m = cell(w,s.x,y);
    if (m !== AIR) return m === STONE;
  }
  return false;
}
function opticalPath(w:GridWorld,nav:Navigator,lamp:Device,x:number,y:number) {
  if(lamp.kind!=='emitter'||!Number.isFinite(lamp.angle))return false;
  const dx=Math.cos(lamp.angle!),dy=Math.sin(lamp.angle!);
  const dot=(x-lamp.x)*dx+(y-lamp.y)*dy;
  if(dot<0 || Math.abs((x-lamp.x)*dy-(y-lamp.y)*dx)>2)return false;
  if(cell(w,lamp.x-2*Math.round(dx),lamp.y-2*Math.round(dy))!==PRISM_CRYSTAL)return false;
  let prism=false,block=0,entry:Point|undefined;
  for(let t=0;t<=dot;t++){
    const xx=Math.round(lamp.x+dx*t),yy=Math.round(lamp.y+dy*t),m=cell(w,xx,yy);
    if(m===PRISM_CRYSTAL)prism=true;
    if(m===PRISM_CRYSTAL||m===CRYSTAL||!hard(m))continue;
    if(m!==STONE&&m!==WOOD)return false;
    if(++block>T)return false;
    entry??={x:xx-dx*5,y:yy-dy*5};
  }
  // The preinstalled shutter is usable only after a reachable, one-tile baffle can actually be excavated.
  return prism && (!entry || nav.near(entry,2*T));
}
export function validateDungeonMap(w: GridWorld, d: MapValidationInput,
  afterNav?:(positions:readonly Point[], path:readonly Point[])=>void): MapValidationReport {
  const nav = new Navigator(w,d.oneWayPlatforms);
  nav.run(d.spawn);
  const portal = typeof d.exit.width === 'number' && typeof d.exit.height === 'number'
    ? { ...d.exit, width: d.exit.width, height: d.exit.height } : undefined;
  const entry = portal ? { x: portal.x + portal.width / 2, y: portal.y + portal.height - H / 2 } : d.exit;
  const landing = portal ? { spawn: spawnRunway(w, d.spawn), exitStandable: exitLanding(w, portal) } : undefined;
  let criticalPathReachable = nav.near(entry);
  let openNav = nav;
  const opened: Rect[] = [];
  for (const door of d.biomeDevices??[]) {
    if (door.kind!=='photoDoor' || !door.width || !door.height ||
      !Number.isFinite(door.sensorX) || !Number.isFinite(door.sensorY)) continue;
    // Only project an open route when a real optical emitter is present, or this sensor is reachable before opening.
    const lit = d.biomeDevices?.some(v=>opticalPath(w,nav,v,door.sensorX!,door.sensorY!));
    if(lit)opened.push({x:door.x,y:door.y,width:door.width,height:door.height});
  }
  if(opened.length) {
    openNav=new Navigator(w,d.oneWayPlatforms,opened); openNav.run(d.spawn);
    criticalPathReachable ||= openNav.near(entry);
  }
  const spawnSafe = safe(w,d.spawn,d) && (landing?.spawn.valid ?? true);
  const wall = d.secretWall;
  let intact = wall.width === T && wall.height >= 4*T;
  for (let y = wall.y; y < wall.y+wall.height && intact; y++) for (let x = wall.x; x < wall.x+T; x++) {
    if (cell(w,x,y) !== STONE) { intact = false; break; }
  }
  const outside = wall.side < 0 ? wall.x-1 : wall.x+wall.width;
  const inside = wall.side > 0 ? wall.x-1 : wall.x+wall.width;
  let approachable = false;
  for (let y = wall.y+H; y < wall.y+wall.height; y++) {
    if (cell(w,outside,y) !== AIR || cell(w,inside,y) !== AIR) continue;
    if (nav.near({x:outside+wall.side*4,y},T+4)) { approachable = true; break; }
  }
  let secretRoomSealed = intact && approachable && !openNav.near(d.secret);
  if(secretRoomSealed && d.grammar){
    // Validate the claimed entrance against the same actor/jet limits. A fake door into a second wall fails.
    const mined=new Navigator(w,d.oneWayPlatforms,[...opened,wall]);
    mined.run(d.spawn);secretRoomSealed=mined.near(d.secret);
  }
  const breachClearanceValid = d.breaches.every(b => {
    let air = 0;
    const y0 = Math.ceil((b.y+b.height)/T)*T;
    for (let y = y0; y < y0+5*T; y++) {
      let open = 0;
      for (let x = b.x; x < b.x+b.width; x++) if (cell(w,x,y) === AIR) open++;
      if (open === 0) return false; // Even a 1px continuous ceiling stops a flood.
      air += open;
    }
    return b.width > 0 && air >= 0.8*b.width*5*T;
  });
  const bodyClear = (p: Point, width: number, height: number) => {
    for (let y = p.y; y < p.y+height; y++) for (let x = p.x; x < p.x+width; x++) {
      if (cell(w,x,y) !== AIR) return false;
    }
    return true;
  };
  const entitiesUnstuck = d.entities.every(e => {
    if (e.kind !== 'E' && e.kind !== 'enemy') return cell(w,e.x,e.y) === AIR;
    const mob = d.enemies?.find(p => p.x === e.x && p.y === e.y);
    if (d.enemies && !mob) return false;
    const size = mob ? enemyStats[mob.kind] : [8,7], extra = mob?.elite ? 2 : 0;
    return bodyClear(e,size[0]+extra,size[1]+extra);
  }) && (d.enemies ?? []).every(mob => {
    const [width,height] = enemyStats[mob.kind], extra = mob.elite ? 2 : 0;
    return bodyClear(mob,width+extra,height+extra);
  });
  afterNav?.(openNav.positions, openNav.pathTo(entry));
  const pacing=d.grammar?.route && d.landmark
    ? measurePacing(w,d.grammar.route,d.landmark,d.biomeId==='CRYSTAL_HALL',secretRoomSealed) : undefined;
  const pacingValid=!pacing||passesPacing(pacing);
  const valid=pacingValid && criticalPathReachable && spawnSafe && secretRoomSealed &&
    breachClearanceValid && entitiesUnstuck && (landing?.exitStandable ?? true);
  return { pacing,pacingValid,valid,landing,
    criticalPathReachable,spawnSafe,secretRoomSealed,breachClearanceValid,entitiesUnstuck,
    reachableStances: nav.positions.length };
}

export { binaryBiomeTiles, computeBiomeMorphometrics } from './BiomeMorphometrics';

/** Sample the real actor's reachable landings before furnishing a new terminal threshold. */
export function terminalSurvey(w:GridWorld,spawn:Point,boards:Rect[]){
  const nav=new Navigator(w,boards);
  nav.run(spawn);
  return (target: Point, all = false) => !all && nav.near(target) ? [] : nav.positions;
}
export function terminalLandings(w:GridWorld,spawn:Point,boards:Rect[],target:Point,all = false){
  return terminalSurvey(w,spawn,boards)(target,all);
}
