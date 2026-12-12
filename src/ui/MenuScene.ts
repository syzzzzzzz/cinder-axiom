import type { SimulationEngine } from '../core/SimulationEngine';
import { AIR, STONE, CRYSTAL, WATER, LAVA, WOOD, FIRE } from '../core/materials';
import { paintDungeonBackdrop } from '../gameplay/DungeonDecor';
import { paintDungeonMasonry } from '../gameplay/DungeonMasonry';
/** A cutaway of the intake vault: the blue spring and geothermal vent use
 * exactly the same cell chemistry and gravity as the playable dungeon. */
export function seedMenuScene(sim: SimulationEngine) {
  if (sim.world.width !== 480 || sim.world.height !== 270) sim.resize(480, 270);
  else sim.clear();
  const w = sim.world;
  paintDungeonBackdrop(
    w,
    [
      { x: 0, y: 0, width: 480, height: 236 },
      { x: 20, y: 126, width: 430, height: 130 },
    ],
    'FROZEN_VAULT',
    'intake-vault',
  );
  for (let x = 0; x < 480; x++) {
    const bed = 231 + Math.floor(11 * Math.sin(x / 39) + 5 * Math.cos(x / 15));
    for (let y = bed; y < 270; y++) w.set(x, y, STONE);
    for (let y = 217; y < bed; y++) w.set(x, y, LAVA);
    if (x < 348 || x > 355) {
      const lip = 32 + Math.round(3 * Math.sin(x / 29));
      for (let y = lip; y < lip + 6; y++) w.set(x, y, STONE);
    }
  }
  for (const [cx, base, height, rad] of [
    [20, 229, 146, 9],
    [54, 231, 60, 7],
    [396, 221, 101, 9],
    [457, 229, 165, 12],
    [439, 223, 63, 6],
  ]) {
    for (let j = 0; j < height; j++) {
      const half = Math.min(rad, Math.ceil((height - j) * 0.36));
      const drift = Math.floor(j * 0.065);
      for (let dx = -half; dx <= half; dx++) {
        const x = cx + dx + drift,
          y = base - j;
        w.set(x, y, CRYSTAL);
        const i = y * 480 + x,
          v = dx < -half * 0.35 ? 18 : dx > half * 0.5 ? -19 : 0;
        w.colorRGBA[i] = 0xff000000 | ((177 + v) << 16) | ((153 + v) << 8) | (101 + v);
      }
    }
  }
  for (let x = 55; x < 136; x++) {
    for (let y = 139; y < 145; y++) w.set(x, y, WOOD);
  }
  for (let y = 34; y < 218; y++) for (let x = 349; x < 352; x++) w.set(x, y, WATER);
  paintDungeonMasonry(w, 'FROZEN_VAULT');
  sim.dirty.curr.rect(0, 0, 479, 269);
  sim.changed = true;
}
export function stepMenuScene(sim: SimulationEngine) {
  const w = sim.world,
    t = sim.ticks;
  for (let x = 348; x < 354; x++) if (w.mat[29 * 480 + x] === AIR) w.set(x, 29, WATER);
  sim.dirty.curr.rect(343, 25, 357, 40);
  // Stagger the reservoir outlets. A blocked port keeps its contents: a water
  // pixel or a cooled crust can only be displaced/changed by the simulation.
  for (let x = 345 + t % 4; x < 359; x += 4) {
    if (w.mat[211 * 480 + x] !== AIR) continue;
    w.set(x, 211, LAVA);
    sim.dirty.paint(x, 211);
  }
  if (t % 7 === 0) {
    const x = 92 + ((t >> 2) % 3);
    if (w.mat[138 * 480 + x] === AIR) w.set(x, 138, FIRE);
    sim.dirty.curr.rect(87, 129, 99, 147);
  }
}
