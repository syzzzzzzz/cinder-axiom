import * as M from './materials';
import type { GridWorld } from './GridWorld';
import type { AtmosphereField } from '../physics/AtmosphereField';
import { physicsObserver } from './PhysicalObservations';

// Dimensionless sandbox states, not physical fuel or oxidizer measurements.
export const STARVED = 0.28;
function besideWater(w: GridWorld, i: number) {
  const x = i % w.width;
  return (x > 0 && w.mat[i-1] === M.WATER) || (x+1 < w.width && w.mat[i+1] === M.WATER) ||
    w.mat[i-w.width] === M.WATER || w.mat[i+w.width] === M.WATER;
}
export function dampFuel(w: GridWorld, i: number) {
  return M.properties[w.mat[i]].wettable && M.ignition[w.mat[i]] &&
    (w.moisture[i] > 32 || besideWater(w,i));
}
export function weatherFuel(w: GridWorld, i: number) {
  const p=M.properties[w.mat[i]];
  if (p.needsAirFace && (w.flags[i]&M.BURNING) && !hasFreshFace(w,i)) {
    w.flags[i]&=~M.BURNING; w.burn[i]=0; w.lightMetaRGBA[i]=M.meta(w.mat[i]);
    return true;
  }
  if (!M.ignition[w.mat[i]] || !p.wettable) return false;
  const before = w.moisture[i];
  if (besideWater(w,i)) w.moisture[i] = Math.min(255, before + 40);
  else if (before) w.moisture[i] = Math.max(0, before - (w.temp[i] > 80 ? 12 : 1));
  if (dampFuel(w,i) && (w.flags[i] & M.BURNING)) {
    w.flags[i] &= ~M.BURNING;
    w.lightMetaRGBA[i] = M.meta(w.mat[i]);
    w.burn[i] = 0;
    return true;
  }
  return before !== w.moisture[i];
}
function hasFreshFace(w: GridWorld,i: number) {
  const x=i%w.width;
  return (x>0 && w.mat[i-1]===M.AIR) || (x+1<w.width && w.mat[i+1]===M.AIR)
    || w.mat[i-w.width]===M.AIR || w.mat[i+w.width]===M.AIR;
}
function airFace(m: number) { return m === M.AIR || M.phase[m] === M.GAS; }
export function exposedFuel(w: GridWorld,i: number) {
  if (airFace(w.mat[i])) return true;
  const x=i%w.width;
  return (x>0 && airFace(w.mat[i-1])) || (x+1<w.width && airFace(w.mat[i+1])) ||
    (i>=w.width && airFace(w.mat[i-w.width])) || (i+w.width<w.size && airFace(w.mat[i+w.width]));
}
export function canLight(w: GridWorld, i: number, air?: AtmosphereField) {
  const m = w.mat[i], p = M.properties[m];
  if (!M.ignition[m] || dampFuel(w,i)) return false;
  if (m === M.THERMITE && w.temp[i] < M.autoIgnitionTemp[m]) return false;
  if (p.needsAirFace && !hasFreshFace(w,i)) return false;
  return p.selfOxidizing || !p.oxygenDemand || !air?.enabled ||
    (exposedFuel(w,i) && air.oxygenAt(i % w.width, Math.floor(i/w.width)) >= STARVED);
}
export function lightFuel(w: GridWorld, i: number, air?: AtmosphereField) {
  if (w.flags[i] & M.BURNING || !canLight(w,i,air)) return false;
  const m = w.mat[i];
  if (m === M.OIL) physicsObserver(w)?.event('oilIgnited');
  w.flags[i] |= M.BURNING;
  w.burn[i] = m === M.GUNPOWDER ? 1 + i % 3 : M.fuel[m];
  if (m === M.THERMITE) {
    w.life[i] = 180 + i % 61;
    w.temp[i] = 2200;
  }
  w.lightMetaRGBA[i] = M.burningMeta(m);
  return true;
}

// Cap oxygen at the unoccupied fraction of this 4x4 atmosphere cell.
// A stationary inert packet is not a perpetual oxygen sink.
export function inertAirCapacity(w: GridWorld, x: number, y: number) {
  const x0 = x & ~3, y0 = y & ~3;
  const x1 = Math.min(w.width,x0+4), y1 = Math.min(w.height,y0+4);
  let inert = 0;
  for (let b=y0;b<y1;b++) for (let a=x0;a<x1;a++) {
    const m = w.mat[b*w.width+a];
    if (m === M.CARBON_DIOXIDE || m === M.COLD_NITROGEN) inert++;
  }
  return 1-inert/((x1-x0)*(y1-y0));
}
