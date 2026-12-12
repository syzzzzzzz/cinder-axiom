import { signalPrismLight } from './PrismSignals';
import { emitDiscovery } from '../progression/DiscoverySignals';
import type { SimulationEngine } from '../core/SimulationEngine';
import * as M from '../core/materials';
import type { SpellTarget } from './WandCatalog';
import { ELEMENT_STATS, type ElementId } from './ElementSpellStats';
export { ELEMENT_IDS, ELEMENT_STATS, isElement } from './ElementSpellStats';

type Glow = (x: number, y: number, r: number, g: number, b: number, life: number) => void;
export interface PrismRay {
  depth: number; angle: number; damage: number; range: number;
  x: number; y: number; endX: number; endY: number;
}
export function tracePrism(sim: SimulationEngine, x: number, y: number, angle: number,
  glow: Glow, target: (x: number, y: number) => SpellTarget | undefined,
  damage: (t: SpellTarget, amount: number, x: number, y: number) => void,
  terminal?: (x: number, y: number) => void, focused=false, passive=false) {
  const rays: PrismRay[] = [];
  const w = sim.world;
  function trace(ox: number, oy: number, dir: number, range: number, power: number, depth: number) {
    const ray = { x: ox, y: oy, angle: dir, range, damage: power, depth, endX: ox, endY: oy };
    rays.push(ray);
    const dx = Math.cos(dir), dy = Math.sin(dir);
    // A child may emerge through its parent lens; only a new crystal interface splits it again.
    let inside = depth > 0, attenuated = false, prev = -1;
    const pierced = focused ? new Set<SpellTarget>() : undefined;
    let lastAirX = Math.floor(ox), lastAirY = Math.floor(oy);
    for (let d = 0.5; d <= range; d += 0.5) {
      const a = Math.floor(ox + dx * d), b = Math.floor(oy + dy * d);
      if (a < 0 || b < 0 || a >= w.width || b >= w.height) break;
      const i = a + b * w.width, m = w.mat[i];
      if (prev === i) continue;
      prev = i; ray.endX = a; ray.endY = b;
      if (!attenuated && (m === M.SMOKE || m === M.STEAM)) {
        power *= 0.5;
        attenuated = true;
      }
      const k = Math.min(1, power / ELEMENT_STATS.PRISM_BEAM.damage);
      glow(a, b, 110 * k, 195 * k, 255 * k, 3);
      let victim = target(a, b);
      if (victim) {
        const hp=victim.hp ?? 0, hidden=depth>0 && victim.combatant && blockedDirect(sim,x,y,a,b);
        damage(victim, power, a, b);
        if(hidden && hp>(victim.hp??hp))
          emitDiscovery(w,'L02');
      }
      const prism = m === M.PRISM_CRYSTAL;
      if (!victim && (!prism || inside) && (prism || m === M.AIR || M.phase[m] === M.GAS || m === M.SPARK)) {
        lastAirX = a; lastAirY = b;
        inside = prism;
        continue;
      }
      if (!passive) {
        w.temp[i] = Math.min(3000, w.temp[i] + 220);
        sim.thermal.active.rect(a, b, a, b);
        sim.dirty.paint(a, b);
      }
      if (!victim && prism && depth < 2) {
        if (!passive) emitDiscovery(w,'L01');
        for (const turn of [-25, 0, 25])
          trace(a + 0.5, b + 0.5, dir + turn * Math.PI / 180, range * 0.55, power * 0.55, depth + 1);
      }
      break;
    }
    if (depth === 0) terminal?.(lastAirX, lastAirY);
  }
  trace(x, y, angle, focused ? 432 : 240, 22, 0);
  if (!passive) signalPrismLight(w,rays);
  return rays;
}

function free(sim: SimulationEngine, x: number, y: number) {
  const w = sim.world;
  if (x < 0 || y < 0 || x >= w.width || y >= w.height) return false;
  const m = w.mat[x + y * w.width];
  return m === M.AIR || M.phase[m] === M.GAS;
}
function connected(sim: SimulationEngine, x: number, y: number, a: number, b: number) {
  const w = sim.world, steps = Math.max(Math.abs(a - x), Math.abs(b - y));
  for (let n = 1; n < steps; n++) {
    const k = Math.round(x + (a - x) * n / steps), j = Math.round(y + (b - y) * n / steps);
    const m = w.mat[k + j * w.width];
    if (m !== M.AIR && M.phase[m] === M.SOLID) return false;
  }
  return true;
}
function scatter(sim: SimulationEngine, x: number, y: number, m: number, count: number, hot: boolean) {
  let placed = 0;
  for (let ring = 0; ring <= 8 && placed < count; ring++) {
    for (let j = -ring; j <= ring && placed < count; j++)
      for (let k = -ring; k <= ring && placed < count; k++) {
        const a = x + k, b = y + j;
        if (Math.max(Math.abs(j), Math.abs(k)) !== ring || !free(sim, a, b)) continue;
        if (!connected(sim, x, y, a, b)) continue;
        sim.brush(a, b, 0, m);
        if (!placed && hot) {
          sim.world.temp[a + b * sim.world.width] = 900;
          sim.thermal.active.rect(a, b, a, b);
          sim.markBreachSource(a, b, 4);
        }
        placed++;
      }
  }
}
export function elementImpact(sim: SimulationEngine, id: ElementId, x: number, y: number, dx: number,
  dy: number, victim?: SpellTarget) {
  if (id === 'THERMITE_LANCE') scatter(sim, x, y, M.THERMITE, 18, true);
  if (id === 'CRYO_JET' || id === 'TAR_WEB') {
    scatter(sim, x, y, id === 'CRYO_JET' ? M.CRYO_GEL : M.STICKY_TAR, 1, false);
    if (victim?.stains) {
      if (id === 'CRYO_JET') victim.stains.brittleTicks = 270;
      else victim.stains.tarTicks = 210;
    }
  }
  if (id === 'ETHER_BOMB') {
    scatter(sim, x, y, M.ETHER, 27, false);
    for (let j = -8; j <= 8; j += 4)
      for (let k = -8; k <= 8; k += 4)
        if (k*k + j*j <= 64 && connected(sim,x,y,x+k,y+j) && (free(sim,x+k,y+j) || (j === 0 && k === 0)))
          sim.atmosphere.feedVapor(x+k,y+j,0.45,true);
  }
  if (id === 'MUD_GLOB') {
    // Lay the square on the incident side rather than carving through its supporting wall.
    const ox = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? -11 : 0) : -6;
    const oy = Math.abs(dx) > Math.abs(dy) ? -6 : (dy > 0 ? -11 : 0);
    for (let j=0;j<12;j++) for (let k=0;k<12;k++) {
      const a = x + ox + k, b = y + oy + j;
      if (free(sim,a,b)) sim.brush(a,b,0,M.MUD);
    }
  }
}

// A real thermal source, never an immediate replacement with stone. Wet mud still has to dry in simulation.
export function heatMud(sim: SimulationEngine, x: number, y: number) {
  const w = sim.world;
  for (let j = Math.max(0, y-2); j <= Math.min(w.height-1, y+2); j++)
    for (let k = Math.max(0, x-2); k <= Math.min(w.width-1, x+2); k++) {
      const i = j*w.width+k;
      if (w.mat[i] !== M.MUD) continue;
      w.temp[i] = Math.min(800, w.temp[i]+300);
      sim.dirty.paint(k,j);
      sim.thermal.active.rect(k,j,k,j);
    }
}

// Test only intermediate opaque cells: neither the splitter nor the victim is itself a blocking wall.
function blockedDirect(sim:SimulationEngine,x:number,y:number,tx:number,ty:number) {
  const w=sim.world, dx=tx+.5-x,dy=ty+.5-y,steps=Math.ceil(Math.max(Math.abs(dx),Math.abs(dy))*2);
  for(let n=1;n<steps;n++){
    const a=Math.floor(x+n*dx/steps),b=Math.floor(y+n*dy/steps);
    if(a===tx && b===ty) break;
    if((w.lightMetaRGBA[a+b*w.width]>>>24)>200) return true;
  }
  return false;
}
