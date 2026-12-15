import type { SimulationEngine } from '../core/SimulationEngine';
import { AIR, POWDER, SAND, mobilePhase, properties } from '../core/materials';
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

// Move only loose sand in contact with the body, preserving every grain and its cell state.
export function clearBuriedSand(s: SimulationEngine, x: number, y: number, w: number, h: number, dir: number) {
  const l = Math.floor(x), r = lastTouchedPixel(x, w) + 1;
  const t = Math.max(0, Math.floor(y)), b = Math.min(s.world.height, lastTouchedPixel(y, h) + 1);
  for (let j = t; j < b; j++)
    for (let i = Math.max(0, l); i < Math.min(s.world.width, r); i++) {
      const k = j * s.world.width + i;
      if (s.world.mat[k] !== SAND || (s.world.flags[k] & FOUNDATION) || s.world.isBedrock(i, j)) continue;
      for (let attempt = 0; attempt < 2; attempt++) {
        const d = attempt ? -dir : dir;
        let dst = d > 0 ? r : l - 1;
        while (
          dst >= 0 &&
          dst < s.world.width &&
          Math.abs(dst - i) <= 12 &&
          s.world.mat[j * s.world.width + dst] === SAND
        )
          dst += d;
        if (
          dst < 0 ||
          dst >= s.world.width ||
          Math.abs(dst - i) > 12 ||
          s.world.isBedrock(dst, j) ||
          s.world.mat[j * s.world.width + dst] !== AIR
        )
          continue;
        s.world.swap(k, j * s.world.width + dst);
        s.dirty.paint(i, j);
        s.dirty.paint(dst, j);
        s.changed = true;
        break;
      }
    }
}
