import type { GridWorld } from '../core/GridWorld';
import type { SimulationEngine } from '../core/SimulationEngine';
import * as M from '../core/materials';

function box(w: GridWorld, x0: number, y0: number, width: number, height: number, mat: number, heat?: number) {
  for (let y = y0; y < y0 + height; y++)
    for (let x = x0; x < x0 + width; x++) {
      w.set(x, y, mat);
      if (heat !== undefined && x >= 0 && y >= 0 && x < w.width && y < w.height) w.temp[y * w.width + x] = heat;
    }
}
/** Identical little furnaces: one manually ventable, one sealed control. The third room has a sacrificial lid. */
export function seedAtmosphereShowcase(w: GridWorld) {
  for (const x of [80, 212]) {
    box(w, x, 106, 64, 51, M.METAL, 410);
    box(w, x + 8, 114, 48, 32, M.AIR, 330);
    box(w, x + 8, 134, 48, 12, M.WOOD, 420);
    box(w, x + 8, 115, 48, 18, M.FIRE);
    box(w, x + 56, 115, 8, 20, M.STONE);
  }
  box(w, 332, 104, 88, 56, M.METAL, 170);
  box(w, 340, 112, 72, 40, M.AIR, 120);
  box(w, 356, 104, 36, 8, M.AIR);
  box(w, 356, 108, 36, 4, M.WOOD, 130);
  box(w, 341, 140, 70, 12, M.WATER, 160);
  box(w, 24, 158, 430, 9, M.STONE);
}
export function pulseAtmosphereShowcase(sim: SimulationEngine) {
  if (sim.ticks < 24 || (sim.atmosphere.enabled && !sim.atmosphere.smolders)) return true;
  for (let y = 116; y < 134; y++) for (let x = 136; x < 144; x++) sim.world.set(x, y, M.AIR);
  sim.dirty.curr.rect(132, 112, 147, 138);
  sim.changed = true;
  return true;
}
