import type { SimulationEngine } from '../core/SimulationEngine';
import { POWDER, mobilePhase, properties } from '../core/materials';
import { FOUNDATION } from '../core/TerrainHardness';
import { blocksBody, lastTouchedPixel, pixelAABBBlocked } from './PlayerCollision';

export function looseFooting(material: number) {
  return mobilePhase[material] === POWDER && !properties[material].loadBearing;
}

/** The toe disturbs only the new leading column of a <=4 px loose layer on firm support. */
export function scatterFooting(
  s: SimulationEngine, x: number, y: number, nx: number, width: number, height: number, speed: number,
) {
  const w = s.world, dir = nx > x ? 1 : -1;
  const col = dir > 0 ? lastTouchedPixel(nx, width) : Math.floor(nx);
  const prior = dir > 0 ? lastTouchedPixel(x, width) : Math.floor(x);
  const foot = lastTouchedPixel(y, height);
  if (col === prior || col < 0 || col >= w.width || foot + 1 >= w.height || foot < 3) return;
  const bottom = foot * w.width + col, under = w.mat[bottom + w.width];
  if (!looseFooting(w.mat[bottom]) || !blocksBody(under) || looseFooting(under) ||
      !pixelAABBBlocked(s, x, y + .16, width, height, y + height)) return;
  let top = foot;
  while (top > foot - 4 && looseFooting(w.mat[(top - 1) * w.width + col])) top--;
  if (top === foot - 4 || w.isBedrock(col, foot)) return;
  // Do not disturb particles beyond a solid head/torso obstruction in the same new column.
  for (let row = Math.floor(y); row < top; row++)
    if (blocksBody(w.mat[row * w.width + col])) return;
  const lateral = dir * (.48 + Math.min(1, Math.abs(speed) * .55));
  for (let row = top; row <= foot; row++) {
    const cell = row * w.width + col;
    if (w.isBedrock(col, row) || (w.flags[cell] & FOUNDATION) || !s.particles.lift(cell, lateral, -.62)) break;
    s.changed = true;
  }
}
