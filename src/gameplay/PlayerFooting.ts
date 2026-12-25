import type { SimulationEngine } from '../core/SimulationEngine';
import { AIR, ASH, CHARCOAL, MUD, POWDER, ROCK, SAND, mobilePhase, properties } from '../core/materials';
import { FOUNDATION } from '../core/TerrainHardness';
import { DETACHED } from '../core/Acid';
import { blocksBody, lastTouchedPixel, MAX_STEP_UP, pixelAABBBlocked } from './PlayerCollision';

function detachedGrain(material: number, flags: number) {
  return !!(flags & DETACHED) && !(flags & FOUNDATION) && properties[material].loadBearing;
}
export function looseFooting(material: number, flags = 0) {
  return !(flags & FOUNDATION) &&
    (detachedGrain(material, flags) || mobilePhase[material] === POWDER && !properties[material].loadBearing);
}

const THIN = 4;

/** Sweep only the new toe column. Dust on a step isn't part of the step's masonry height. */
export function scatterFooting(
  s: SimulationEngine, x: number, y: number, nx: number, width: number, height: number, speed: number,
  previousBottom = y + height,
) {
  const w = s.world, dir = nx > x ? 1 : -1;
  const col = dir > 0 ? lastTouchedPixel(nx, width) : Math.floor(nx);
  const prior = dir > 0 ? lastTouchedPixel(x, width) : Math.floor(x);
  const foot = lastTouchedPixel(y, height);
  if (col === prior || col < 0 || col >= w.width || foot + 1 >= w.height) return;
  let toe = foot;
  while (toe >= foot - MAX_STEP_UP && toe >= 0) {
    const cell = toe * w.width + col, m = w.mat[cell];
    if (looseFooting(m, w.flags[cell])) break;
    if (!blocksBody(m)) return;
    toe--;
  }
  const rise = foot - toe;
  if (rise > MAX_STEP_UP || y < rise) return;
  const support = (toe + 1) * w.width + col, under = w.mat[support];
  if (!blocksBody(under) || looseFooting(under, w.flags[support]) || w.isBedrock(col, toe)) return;
  // A layer of non-supporting ash can carry a few hard grains. Count those grains,
  // not the ash under them, against the 4 px allowance. Leave deep pure residue alone.
  const head = Math.floor(y) - rise;
  let top = toe, grains = 0;
  for (; top >= head; top--) {
    const k = top * w.width + col;
    if (!looseFooting(w.mat[k], w.flags[k])) break;
    if (w.isBedrock(col, top) || (w.flags[k] & FOUNDATION)) return;
    if (blocksBody(w.mat[k]) && ++grains > THIN) return;
  }
  top++;
  const deep = toe - top >= THIN;
  if (deep && !grains) return;
  // No airborne digging, through-ceiling ejection or scattering behind a blocked torso.
  if (!pixelAABBBlocked(s, x, y + .16, width, height, previousBottom) ||
      rise && pixelAABBBlocked(s, x, y - rise, width, height + rise, previousBottom)) return;
  for (let row = head; row < top; row++)
    if (blocksBody(w.mat[row * w.width + col])) return;
  const lateral = dir * (.48 + Math.min(1, Math.abs(speed) * .55));
  for (let row = top; row <= toe; row++) {
    const cell = row * w.width + col;
    if (deep && !blocksBody(w.mat[cell])) continue;
    if (s.particles.lift(cell, lateral, -.62)) s.changed = true;
    else if (displaceable(w.mat[cell], w.flags[cell]))
      shiftGrain(s, col, row, Math.floor(x), lastTouchedPixel(x, width), -dir);
  }
}

function displaceable(m: number, flags: number) {
  return detachedGrain(m, flags) || m === SAND || m === ROCK || m === MUD;
}

// A bounded swap keeps the whole packet intact even with a full particle pool.
// Check each intervening cell, not just the destination on the other side of the actor.
function shiftGrain(s: SimulationEngine, i: number, j: number, l: number, r: number, d: number) {
  const w = s.world;
  for (let n = 1; n <= 12; n++) {
    const dst = i + n * d, index = j * w.width + dst;
    if (w.isBedrock(dst, j) || (w.flags[index] & FOUNDATION)) break;
    const m = w.mat[index];
    if (displaceable(m, w.flags[index])) continue;
    if (m !== AIR && m !== ASH && m !== CHARCOAL) break;
    if (dst >= l && dst <= r) continue;
    w.swap(j * w.width + i, index);
    s.dirty.paint(i, j);
    s.dirty.paint(dst, j);
    s.changed = true;
    return true;
  }
  return false;
}

// Death debris mixes ROCK and ASH. Shift grains that settle inside the actor before
// ejecting the body, preferring the heel so they don't keep clipping the leading edge.
export function clearBuriedGrains(s: SimulationEngine, x: number, y: number, w: number, h: number, dir: number) {
  const world = s.world, l = Math.floor(x), r = lastTouchedPixel(x, w);
  const t = Math.max(0, Math.floor(y)), b = Math.min(world.height, lastTouchedPixel(y, h) + 1);
  for (let j = t; j < b; j++)
    for (let i = Math.max(0, l); i <= Math.min(world.width - 1, r); i++) {
      const k = j * world.width + i;
      if (!displaceable(world.mat[k], world.flags[k]) || (world.flags[k] & FOUNDATION) ||
          world.isBedrock(i, j)) continue;
      if (!shiftGrain(s, i, j, l, r, -dir)) shiftGrain(s, i, j, l, r, dir);
    }
}
