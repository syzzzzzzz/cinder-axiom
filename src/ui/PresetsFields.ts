import type { GridWorld } from '../core/GridWorld';
import type { SimulationEngine } from '../core/SimulationEngine';
import {
  AIR,
  BURNING,
  CRYSTAL,
  FIRE,
  GUNPOWDER,
  ICE,
  LAVA,
  METAL,
  OIL,
  SMOKE,
  STONE,
  WATER,
  WOOD,
} from '../core/materials';

// Physical set dressing lives in the foreground. The engraving is a separate, inert backing.
function rect(w: GridWorld, x: number, y: number, width: number, height: number, m: number) {
  for (let j = y; j < y + height; j++) for (let i = x; i < x + width; i++) w.set(i, j, m);
}
function hall(w: GridWorld, wind: boolean) {
  for (let y = 0; y < w.height; y++)
    for (let x = 0; x < w.width; x++) {
      const local = ((x + 32) % 80) - 40,
        arch = y < 92 && Math.abs(Math.hypot(local, y - 90) - 35) < 3;
      const joint = y % 9 === 0 || (x + (((y / 9) | 0) % 2) * 11) % 22 === 0;
      const beam = (x + 34) % 80 < 5 && y >= 90;
      const grit = (x * 7 + y * 13 + (x ^ y)) & 3;
      let v = 17 + grit + (joint ? -5 : 0) + (arch || beam ? 14 : 0);
      if (y === 29 || y === 31 || y === 239 || (x % 80 === 12 && y > 33 && y < 61)) v += 17;
      const gauge = y >= 242 && y < 247 && x % 10 === 0;
      if (gauge) v += 42;
      w.bgColorRGBA[y * w.width + x] =
        (0xff000000 | ((v + (wind ? 14 : 8)) << 16) | ((v + 8) << 8) | v) >>> 0;
    }
}
export function seedThermalShowcase(w: GridWorld) {
  hall(w, false);
  // A single sealed hearth with stepped end walls, three observation cells and
  // one uninterrupted eight-pixel copper-coloured (METAL) bus around the elbows.
  const end = [198, 237, 283],
    sample = [ICE, WATER, GUNPOWDER];
  for (let r = 0; r < 3; r++) {
    const y = 30 + r * 68,
      x = end[r];
    rect(w, 46, y, x - 46, 68, STONE);
    rect(w, 55, y + 7, x - 55, 54, LAVA);
    rect(w, x, y, 8, 68, METAL);
    if (r > 0) rect(w, Math.min(x, end[r - 1]), y, Math.abs(x - end[r - 1]) + 8, 8, METAL);
    const out = x + 8;
    rect(w, out, y + 8, 165, 7, CRYSTAL);
    rect(w, out + 160, y + 15, 5, 46, CRYSTAL);
    rect(w, out, y + 61, 165, 7, STONE);
    rect(w, out + 24, y + 45, 4, 16, CRYSTAL);
    const run = r === 2 ? 10 : 0;
    if (run) rect(w, out, y + 49, run, 12, METAL);
    rect(w, out + run, y + 49, r === 2 ? 5 : 24, 12, sample[r]);
    // Cold roof fins provide real nucleation sites for vapor. Never spawn steam.
    for (let j = 0; j < 5; j++) rect(w, out + 6 + j * 12, y + 15, 3, 7 + (j % 2) * 3, METAL);
  }
}

const charges = [
  [77, 171],
  [159, 171],
  [252, 171],
] as const;
export function seedWindShowcase(w: GridWorld) {
  hall(w, true);
  rect(w, 23, 74, 432, 8, STONE);
  rect(w, 23, 175, 432, 9, STONE);
  rect(w, 23, 82, 6, 93, CRYSTAL);
  for (const [x, y] of charges) {
    rect(w, x - 5, y, 3, 4, METAL);
    rect(w, x + 3, y, 3, 4, METAL);
    rect(w, x - 2, y, 5, 4, GUNPOWDER);
  }
  for (const x of [113, 200, 291]) {
    rect(w, x, 82, 7, 32, STONE);
    rect(w, x - 2, 113, 11, 4, METAL);
  }
  for (const x of [131, 188, 280]) {
    rect(w, x, 152, 6, 23, METAL);
  }
  // Inlet tracers and pilot burner upstream; the downstream oil is never ignited by scene code.
  rect(w, 42, 135, 15, 16, SMOKE);
  rect(w, 270, 155, 26, 4, METAL);
  rect(w, 293, 151, 3, 4, METAL);
  rect(w, 302, 132, 3, 43, METAL);
  rect(w, 354, 132, 3, 43, METAL);
  rect(w, 305, 136, 49, 39, OIL);
  rect(w, 312, 103, 4, 36, WOOD);
}
export function pulseWindShowcase(sim: SimulationEngine): boolean {
  const w = sim.world;
  for (const [x, y] of charges) {
    const i = (y + 2) * w.width + x;
    if (w.mat[i] === GUNPOWDER && !(w.flags[i] & BURNING)) {
      sim.chemistry.ignite(i);
      sim.dirty.paint(x, y + 2);
      return true;
    }
  }
  return false;
}
export function stepFieldShowcase(sim: SimulationEngine, id: number, age: number) {
  if (id !== 13) return;
  const w = sim.world;
  if (age % 4 === 0) {
    for (let k = 0; k < 5; k++) {
      const x = 43 + k,
        y = 145 + (age % 7);
      if (w.mat[y * w.width + x] === AIR) {
        w.set(x, y, SMOKE);
        sim.dirty.paint(x, y);
      }
      const fx = 286 + k,
        fy = 150;
      if (w.mat[fy * w.width + fx] === AIR) {
        w.set(fx, fy, FIRE);
        sim.dirty.paint(fx, fy);
      }
    }
  }
  if (age === 45 || age === 105 || age === 165) pulseWindShowcase(sim);
}
