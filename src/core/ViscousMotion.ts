import type { GridWorld } from './GridWorld';
import { POWDER, phase, MaterialTag, tags, properties } from './materials';

/** Only a rejected, physically possible move needs a retry. A motionless cell should sleep. */
export function resistsMotion(w: GridWorld, x: number, y: number, i: number, tick: number) {
  const m = w.mat[i];
  if (!(tags[m] & MaterialTag.VISCOUS)) return false;
  const stride = Math.max(1, Math.round(1 + 3 * properties[m].viscosity));
  if ((Math.imul(i, 31) + tick) % stride === 0) return false;
  if (phase[m] === POWDER) return true;
  return (x > 0 && properties[w.mat[i-1]].loadBearing) ||
    (x+1 < w.width && properties[w.mat[i+1]].loadBearing) ||
    (y > 0 && properties[w.mat[i-w.width]].loadBearing) ||
    (y+1 < w.height && properties[w.mat[i+w.width]].loadBearing);
}
