import { GridWorld } from './GridWorld';
import { W, H, ACID, GLASS, LAVA, METAL, OIL, STONE, WATER, WOOD } from './materials';

export const wizardSpawn = { x: 30, y: 193 };
export const dummySpawn = { x: 270, y: 211, width: 7, height: 11 };
export function seedWizardLab(world: GridWorld) {
  function box(x: number, y: number, w: number, h: number, m: number) {
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) world.set(xx, yy, m);
  }
  for (let x = 0; x < W; x++) {
    const ceiling =
      19 +
      Math.floor(4 * Math.sin(x * 0.11) + 3 * Math.sin(x * 0.043) + Math.abs(Math.sin(x * 0.076)) * 10);
    box(x, 0, 1, ceiling, STONE);
  }
  box(0, 231, W, 39, STONE);
  box(0, 0, 6, H, STONE);
  box(W - 6, 0, 6, H, STONE);
  box(6, 205, 78, 26, STONE);
  for (let n = 0; n < 3; n++) box(48 + n * 3, 204 - n, 19, 1, STONE);
  box(84, 205, 3, 26, STONE);
  box(87, 213, 50, 18, OIL);
  box(137, 202, 6, 29, STONE);
  box(143, 205, 78, 26, WATER);
  box(221, 201, 5, 30, STONE);
  box(226, 205, 33, 26, STONE);
  box(259, 206, 3, 25, STONE);
  box(262, 211, 25, 20, WATER);
  box(287, 206, 3, 25, STONE);
  box(290, 205, 48, 26, STONE);
  box(333, 205, 5, 26, STONE);
  box(338, 215, 59, 16, ACID);
  box(335, 211, 3, 20, GLASS);
  box(338, 228, 59, 3, GLASS);
  box(397, 210, 3, 21, GLASS);
  box(400, 205, 4, 26, STONE);
  box(404, 205, 31, 26, STONE);
  box(435, 218, 34, 13, LAVA);
  box(469, 193, 5, 38, STONE);
  box(102, 151, 29, 3, WOOD);
  box(206, 167, 35, 3, WOOD);
  box(302, 162, 26, 3, WOOD);
  box(353, 177, 30, 3, METAL);
  // One short, replaceable dry test wall for the digging beam.
  box(315, 186, 5, 19, STONE);
  box(63, 126, 5, 39, STONE);
  box(381, 94, 12, 43, STONE);
}
