import type { GridWorld } from './GridWorld';
import { AIR, GAS, LIQUID, POWDER, phase, properties, density, startTemperature } from './materials';

// An electric spark is stationary as an effect, but never a solid barrier to moving packets.
export const gasSpace = Uint8Array.from(properties,p=>Number(p.phase==='GAS' || p.phase==='FIRE'));

/** Gas packets use their tabulated density at spawn temperature, then expand as they warm. */
export function gasDensity(w: GridWorld, i: number) {
  const m = w.mat[i];
  return density[m] * (273.15 + startTemperature[m]) / Math.max(65, 273.15 + w.temp[i] + w.tempFraction[i]);
}

export function gravityTarget(w: GridWorld, i: number, j: number, p: number, dy: number) {
  const m = w.mat[i], t = w.mat[j], other = phase[t];
  if (t === AIR) return true;
  if (p === POWDER || p === LIQUID) {
    return gasSpace[t] !== 0 || (other === LIQUID && density[m] > density[t]);
  }
  if (dy < 0 && other === LIQUID) return true;
  if (other !== GAS || m === t) return false;
  return dy * (gasDensity(w, i) - gasDensity(w, j)) > 0;
}
