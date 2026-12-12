// A local, repeatable sideways draft breaks ruler-straight vent columns.
// Steam can trade places with water, rather than skimming under it to the
// first hole. Never swap into solid cells or displace a cell twice per step.
import { AIR, LIQUID, MOVED, phase, GAS, density, STEAM } from './materials';
import { GridWorld } from './GridWorld';
interface SteamHost {
  world: GridWorld;
  ticks: number;
  move(x: number, y: number, i: number, xx: number, yy: number, j: number): void;
}
export function riseSteam(sim: SteamHost, x: number, y: number, i: number) {
  const w = sim.world,
    W = w.width;
  let seed =
    Math.imul(x >> 2, 0x1f123bb5) ^ Math.imul(y >> 2, 0x62b9b25) ^ Math.imul(sim.ticks >> 3, 0x51db7a1);
  seed = Math.imul(seed ^ (seed >>> 16), 0x45d9f3b);
  seed ^= seed >>> 16;
  const d = seed & 1 ? 1 : -1,
    slant = (seed >>> 1) % 4 !== 0;
  if (y > 0) {
    for (let k = 0; k < 3; k++) {
      const dx = slant ? (k === 0 ? d : k === 1 ? 0 : -d) : k === 0 ? 0 : k === 1 ? d : -d,
        xx = x + dx;
      if (xx < 0 || xx >= W) continue;
      if (dx) {
        const side = w.mat[i + dx];
        if (side !== AIR && phase[side] !== LIQUID && phase[side] !== GAS) continue;
      }
      const j = i - W + dx,
        m = w.mat[j];
      if (
        w.flags[j] & MOVED ||
        (m !== AIR && phase[m] !== LIQUID && !(phase[m] === GAS && density[m] > density[STEAM]))
      )
        continue;
      sim.move(x, y, i, xx, y - 1, j);
      return;
    }
  }
  // Spread short distances under a ceiling or an obstruction.
  for (let k = 0; k < 2; k++) {
    const dx = k ? -d : d,
      xx = x + dx;
    if (xx < 0 || xx >= W) continue;
    const j = i + dx;
    if (w.mat[j] === AIR && !(w.flags[j] & MOVED)) {
      sim.move(x, y, i, xx, y, j);
      return;
    }
  }
}
