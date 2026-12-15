import { AIR, METAL, SOLID, WATER, phase } from '../core/materials';
import type { SimulationEngine } from '../core/SimulationEngine';
import type { TowerLayout } from './TowerGen';

type Point = { x: number; y: number };
export type PressureDevice = Point & { kind: 'blower' | 'sluice'; outletX: number; outletY: number };
type Tank = { x: number; y: number; half: number; height: number };
type Mounted = { d: PressureDevice; on: boolean };

const CLOSE = 15, SLOT = 12;
const at = (s: SimulationEngine, x: number, y: number) => s.world.mat[y * s.world.width + x];
const near = (a: Point, b: Point, range: number) =>
  Math.abs(a.x - b.x) < range && Math.abs(a.y - b.y) < range;

const tankSides = [1, -1] as const;
const tankSizes = [8, 6, 5] as const;
function chamber(s: SimulationEngine, p: Point, route: readonly Point[]): Tank | undefined {
  for (const half of tankSizes) for (const side of tankSides) {
    const x = p.x + 3 + side * (half + 6), y = p.y - 4, height = half + 2;
    if (route.some(q => q.x + 6 > x - half && q.x < x + half + 1 && q.y < y + 2 && q.y + 12 > y - height))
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
  const protectedSites = [t.spawn, t.exit, ...t.chests, ...(t.encounters ?? [])];
  for (const [idx, p] of walk.entries()) {
    if (p.x < 45 || p.y < 35 || p.x >= s.world.width - 45 ||
        protectedSites.some(q => near(p, q, 30)) || found.some(q => near(p, q, 75))) continue;
    if (t.vault && Math.abs(p.x - t.vault.x) < 130 && Math.abs(p.y - t.vault.y) < 74) continue;
    if (phase[at(s, p.x + 3, p.y + 12)] !== SOLID || near(p, t.spawn, 115)) continue;
    if (!found.length && idx > walk.length * .12 && at(s, p.x + 10, p.y + 6) === AIR) {
      found.push({ kind: 'blower', x: p.x + 3, y: p.y + 7, outletX: p.x + 10, outletY: p.y + 5 });
    } else if (found.length === 1 && idx > walk.length * .28) {
      const tank = chamber(s, p, walk);
      if (!tank) continue;
      stampTank(s, tank);
      found.push({ kind: 'sluice', x: p.x + 3, y: p.y + 7, outletX:tank.x, outletY:tank.y });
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
