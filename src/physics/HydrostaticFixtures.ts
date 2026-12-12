import type { GridWorld } from '../core/GridWorld';
import { AIR, STONE, WATER } from '../core/materials';

export const HYDROSTATIC_LAB = 21;
// Coordinates refer to the production 480×270 sandbox. The ducts use 4px-aligned interiors.
export const CHANNELS = {
  left: 52, right: 172, width: 20, bottom: 208, leftSurface: 108, rightSurface: 152,
  dam: 368, crest: 132, damGauge: 340, spillGauge: 416,
} as const;

function rect(w: GridWorld, x: number, y: number, x1: number, y1: number, material: number) {
  for (let j = y; j < y1; j++) for (let i = x; i < x1; i++) w.set(i, j, material);
}

export function seedHydrostaticFixtures(w: GridWorld) {
  if (w.width < 460 || w.height < 220) throw new RangeError('Hydrostatic fixture requires at least 460×220 cells');
  // Two open legs share only a real submerged bottom duct. No hidden transfer endpoint.
  rect(w, 44, 72, 200, 216, STONE);
  rect(w, 52, 72, 72, 208, AIR);
  rect(w, 172, 72, 192, 208, AIR);
  rect(w, 52, 192, 192, 208, WATER);
  rect(w, 52, CHANNELS.leftSurface, 72, 192, WATER);
  rect(w, 172, CHANNELS.rightSurface, 192, 192, WATER);
  // Reservoir overtops the visible weir, falling into an initially dry tail basin.
  rect(w, 252, 84, 460, 216, STONE);
  rect(w, 260, 84, 452, 208, AIR);
  rect(w, CHANNELS.dam, CHANNELS.crest, 376, 208, STONE);
  rect(w, 260, 108, CHANNELS.dam, 208, WATER);
  for (let y = 64; y < 228; y++) for (let x = 34; x < 466; x++) {
    if (x % 12 !== 0) continue;
    const accent = y % 16 === 0 || (y % 8 === 0 && x % 24 === 0);
    w.bgColorRGBA[y * w.width + x] = accent ? 0xff6a563b : 0xff241d17;
  }
}

function surface(w: GridWorld, x0: number, x1: number, bottom: number) {
  const rows: number[] = [];
  for (let x = x0; x < x1; x++) {
    let y = bottom;
    while (y > 0 && w.mat[(y - 1) * w.width + x] === WATER) y--;
    rows.push(y);
  }
  rows.sort((a,b) => a - b);
  return rows[rows.length >> 1];
}

export function readHydrostaticFixture(w: GridWorld) {
  const c = CHANNELS;
  const left = surface(w, c.left, c.left + c.width, c.bottom);
  const right = surface(w, c.right, c.right + c.width, c.bottom);
  let spill = 0, water = 0;
  for (let i = 0; i < w.size; i++) if (w.mat[i] === WATER) {
    water++;
    if (i%w.width >= 376 && i%w.width < 452) spill++;
  }
  return { left, right, difference: Math.abs(left-right), spill, water };
}
