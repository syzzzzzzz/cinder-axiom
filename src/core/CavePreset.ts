import { GridWorld } from './GridWorld';
import { W, H, STONE, WOOD, WATER } from './materials';

// Heights are in simulation pixels; the lake is level, not painted over the bank.
export function seedCave(world: GridWorld) {
  const pillars = [
    [68, 137, 12],
    [180, 161, 6],
    [286, 117, 14],
    [388, 149, 10],
  ];
  for (let x = 0; x < W; x++) {
    const crag = Math.sin(x * 0.16) * 2 + Math.sin(x * 0.63);
    const roof = Math.round(
      27 + 8 * Math.sin(x * 0.034) + crag + Math.max(0, 1 - Math.abs(((x + 9) % 53) - 26) / 7) * 19,
    );
    const basin = Math.max(0, Math.min(1, (x - 160) / 36, (332 - x) / 42));
    const floor = Math.round(207 + 4 * Math.sin(x * 0.053) + crag + 32 * basin);
    for (let y = 0; y < H; y++) {
      if (y <= roof || y >= floor || x < 5 || x >= W - 5) world.set(x, y, STONE);
      else if (basin > 0 && y >= 215) world.set(x, y, WATER);
    }
  }
  for (const [cx, top, width] of pillars) {
    for (let y = top; y < 249; y++) {
      const d = y - top,
        mid = cx + Math.round(2 * Math.sin(d * 0.09));
      const span = Math.round(
        Math.min(1, (d + 2) / 10) * (width + Math.sin(d * 0.16) * 1.4 + Math.max(0, d - 48) * 0.09),
      );
      for (let x = mid - span; x <= mid + span; x++) world.set(x, y, STONE);
    }
  }
  for (let y = 184; y < 218; y++)
    for (let x = 156; x <= 160; x++) if (world.mat[y * W + x] !== STONE) world.set(x, y, WOOD);
}
