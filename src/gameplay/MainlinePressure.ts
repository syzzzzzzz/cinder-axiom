import { AIR, METAL, SOLID, WATER, phase } from '../core/materials';
import type { SimulationEngine } from '../core/SimulationEngine';
import type { TowerLayout } from './TowerGen';

type Point = { x: number; y: number };
export type PressureDevice = Point & { kind: 'blower' | 'sluice'; outletX: number; outletY: number };
type Tank = { x: number; y: number; half: number; height: number };
type Sweep={left:number;right:number;top:number;bottom:number};
type Mounted = { d: PressureDevice; on: boolean };

const CLOSE = 15, SLOT = 12;
const at = (s: SimulationEngine, x: number, y: number) => s.world.mat[y * s.world.width + x];
const near = (a: Point, b: Point, range: number) =>
  Math.abs(a.x - b.x) < range && Math.abs(a.y - b.y) < range;

const tankSides = [1, -1] as const;
const tankSizes = [8, 6, 5] as const;
function chamber(s:SimulationEngine,p:Point,route:readonly Sweep[],reserved:readonly Point[]):Tank|undefined{
  for(const gap of [10,24,40,56])for(const half of tankSizes)for(const side of tankSides){
    const x=p.x+side*(half+gap),y=p.y-4,height=half+2;
    if(reserved.some(q=>q.x>=x-half-14&&q.x<=x+half+14&&q.y>=y-height-14&&q.y<=y+14))continue;
    if(route.some(q=>q.right>x-half&&q.left<x+half+1&&q.top<y+1&&q.bottom>y-height))
      continue;
    let clear = true;
    for (let j = y - height; j <= y && clear; j++) for (let i = x - half; i <= x + half; i++) {
      if (at(s, i, j) !== AIR) { clear = false; break; }
    }
    if (clear) return { x, y, half, height };
  }
}
function stampTank(s: SimulationEngine, {x, y, half, height}: Tank) {
  const w = s.world;
  for (let j = -height; j <= 0; j++) for (let i = -half; i <= half; i++) {
    const material = i === -half || i === half || j === 0 || j === -height ? METAL : j === 1-height ? AIR : WATER;
    if (material !== AIR) w.set(x + i, y + j, material);
  }
  s.dirty.curr.rect(x - half, y - height, x + half, y);
}
/** Add optional real valves along already validated walkable routes, outside tutorial, vault and fight pockets. */
export function installMainlinePressure(s: SimulationEngine, t: TowerLayout, walk: readonly Point[]) {
  const found: PressureDevice[] = [];
  const paths=[walk,...(t.escapeTrail?[t.escapeTrail.path]:[]),...(t.journeyBranches??[]).map(b=>b.path),
    ...(t.regionalJourneys??[]).flatMap(b=>[b.path,b.returnPath])];
  const sweeps=paths.flatMap(path=>path.map((b,i)=>{
    const a=path[i-1]??b;
    return {left:Math.min(a.x,b.x)-5,right:Math.max(a.x,b.x)+5,
      top:Math.min(a.y,b.y)-92,bottom:Math.max(a.y,b.y)+2};
  }));
  const protectedSites=[t.spawn,t.exit,...t.chests,...(t.encounters??[]),...t.enemies,...(t.entities??[]),
    ...(t.escapeTrail?[t.escapeTrail.portal]:[])];
  for (const [idx, p] of walk.entries()) {
    if (p.x < 45 || p.y < 35 || p.x >= s.world.width - 45 ||
        protectedSites.some(q => near(p, q, 30)) || found.some(q => near(p, q, 75))) continue;
    if (t.vault && Math.abs(p.x - t.vault.x) < 130 && Math.abs(p.y - t.vault.y) < 74) continue;
    if (phase[at(s,p.x,p.y)]!==SOLID||near(p,t.spawn,115))continue;
    // Navigator stores the foot row, not the top-left pose. The actuator and nozzle belong above it.
    const aya=p.y-6,nozzleX=p.x+10,nozzleY=p.y-16;
    let opening=true;
    for(let y=nozzleY-10;y<=nozzleY+10&&opening;y++)for(let x=nozzleX-6;x<=nozzleX+9;x++)
      if(at(s,x,y)!==AIR){opening=false;break;}
    if(!found.length&&idx>walk.length*.12&&at(s,p.x,aya)===AIR&&opening){
      found.push({kind:'blower',x:p.x,y:aya,outletX:nozzleX,outletY:nozzleY});
    } else if (found.length === 1 && idx > walk.length * .28) {
      const tank = chamber(s,p,sweeps,protectedSites);
      if (!tank) continue;
      stampTank(s, tank);
      found.push({kind:'sluice',x:p.x,y:aya,outletX:tank.x,outletY:tank.y});
      break;
    }
  }
  if (found.length) (t.biomeDevices ??= []).push(...found);
}

export function nearbyPressure(s: SimulationEngine, devices: readonly Mounted[], x: number, y: number) {
  return devices.find(({d, on}) => (d.kind !== 'sluice' || !on) &&
    Math.hypot(d.x - x, d.y - y) <= CLOSE && at(s, d.x, d.y) === AIR);
}

export function usePressureDevice(s: SimulationEngine, m: Mounted) {
  const { d } = m;
  if (d.kind === 'blower') {
    if (m.on) s.airflow.devices.remove(SLOT);
    else if (!s.airflow.devices.set(SLOT, 'blower', d.outletX, d.outletY, 0, 2, 'ambient')) return false;
    m.on = !m.on;
    return true;
  }
  let opened = false;
  for (let x = d.outletX - 2; x <= d.outletX + 2; x++) {
    if (at(s, x, d.outletY) !== METAL) continue;
    s.brush(x, d.outletY, 0, AIR);
    // A connected water column above the open face delivers the reservoir head.
    let head = 0;
    while (head < 12 && at(s, x, d.outletY - head - 1) === WATER) head++;
    if (head) s.particles.lift((d.outletY - 1) * s.world.width + x, 0, Math.sqrt(.32 * head));
    opened = true;
  }
  m.on = true;
  return opened;
}

export function drawPressureFixtures(c: CanvasRenderingContext2D, devices: readonly Mounted[]) {
  for (const {d, on} of devices) {
    c.fillStyle = '#2b2530';
    c.fillRect(d.x - 3, d.y - 4, 7, 7);
    c.fillStyle = on ? '#6bced1' : '#d8a568';
    c.fillRect(d.x - 1, d.y - 2, 3, 3);
  }
}
