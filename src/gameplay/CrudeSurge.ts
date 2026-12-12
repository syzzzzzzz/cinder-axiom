import type { SimulationEngine } from '../core/SimulationEngine';
import { AIR, WATER, OIL, WOOD, GUNPOWDER } from '../core/materials';
import type { TowerLayout } from './TowerGen';

export function convertCrudeSurge(sim: SimulationEngine, t: TowerLayout) {
  // Only convert surviving natural water: never refill a breached reservoir or replace a player's terrain.
  const w = sim.world;
  for (const p of t.pools)
    if (p.material === WATER) {
      for (let y = p.y; y < p.y + p.height; y++)
        for (let x = p.x; x < p.x + p.width; x++)
          if (w.mat[y * w.width + x] === WATER) sim.brush(x, y, 0, OIL);
      p.material = OIL;
    }
  for (const r of t.rooms) {
    const x = r.x + r.width - 28;
    for (let y = r.y + 15; y < r.y + r.height - 8; y++) {
      if (w.mat[(y + 8) * w.width + x] === AIR || w.mat[y * w.width + x] !== AIR) continue;
      let clear = true;
      for (let j = 0; j < 8 && clear; j++)
        for (let k = 0; k < 8; k++)
          if (w.mat[(y + j) * w.width + x + k] !== AIR) {
            clear = false;
            break;
          }
      if (!clear) continue;
      for (let j = 0; j < 8; j++)
        for (let k = 0; k < 8; k++)
          sim.brush(
            x + k,
            y + j,
            0,
            k === 0 || k === 7 || j === 0 || j === 7 ? WOOD : GUNPOWDER,
          );
      break;
    }
  }
}
