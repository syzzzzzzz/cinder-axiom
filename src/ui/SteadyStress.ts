import type { GridWorld } from '../core/GridWorld';
import type { SimulationEngine } from '../core/SimulationEngine';
import { AIR, FIRE, LAVA, METAL, OIL, SAND, WATER, GAS, phase } from '../core/materials';

// The uninterrupted free-fall lanes have a known residence time: a CA grain travels at
// most one row per tick. Metered slots replace the departing mass, not the whole scene.
const feedY = 12;
const feeds = [WATER, OIL, SAND, WATER, SAND] as const;
const floor = (w: GridWorld) => w.height - 12;
function feed(x: number, t: number) {
  const local = x % 48;
  if (local < 5 || local > 20 || (t + Math.floor(x / 48)) % 11 === 0) return AIR;
  const lane = Math.floor(x / 48) % 5;
  if (lane === 4 && t % 71 < 4) return LAVA;
  if (lane === 2 && t % 17 < 2) return FIRE;
  return feeds[lane];
}
function ironwork(w: GridWorld, x: number, y: number) {
  const seam = y % 18 === 0 || (x + (Math.floor(y / 18) % 2) * 15) % 30 === 0;
  const brace = (x + y) % 96 < 3 || (x - y + w.height * 96) % 96 < 3;
  const v = seam ? -6 : brace ? 11 : 0;
  const band = y < 10 || y >= floor(w);
  const r = (band ? 66 : 33) + v, g = (band ? 47 : 38) + v, b = (band ? 37 : 49) + v;
  w.bgColorRGBA[y * w.width + x] = (0xff000000 | b << 16 | g << 8 | r) >>> 0;
}
export function seedSteadyStress(w: GridWorld) {
  w.clear();
  for (let y = 0; y < w.height; y++) for (let x = 0; x < w.width; x++) {
    ironwork(w, x, y);
    if (x < 2 || x >= w.width - 2 || y === w.height - 1 ||
        (y >= 6 && y < feedY && x % 48 >= 3 && x % 48 <= 22)) {
      w.set(x, y, METAL);
    } else if (y >= feedY && y < floor(w)) {
      const m = feed(x, 7810 + feedY - y);
      if (m !== AIR) w.set(x, y, m);
    }
  }
}
function replace(sim: SimulationEngine, x: number, y: number, m: number) {
  sim.world.set(x, y, m);
  sim.dirty.paint(x, y);
  sim.changed = true;
}
export function stepSteadyStress(sim: SimulationEngine, age: number) {
  const w = sim.world;
  for (let x = 2; x < w.width - 2; x++) {
    const m = feed(x, age);
    if (m !== AIR && w.mat[feedY * w.width + x] === AIR) replace(sim, x, feedY, m);
    const y = floor(w), residue = w.mat[y * w.width + x];
    // Exhaust is below the viewing chamber. Only evacuate actual matter.
    if (residue !== AIR && residue !== METAL) replace(sim, x, y, AIR);
    if (phase[w.mat[w.width + x]] === GAS) replace(sim, x, 1, AIR);
  }
  if (age > 0 && age % 93 === 0) {
    const x = 12 + (Math.floor(age / 93) * 96) % Math.max(1, w.width - 24);
    sim.explodeFromSpell(x, floor(w) - 18, 7, 1);
  }
}
