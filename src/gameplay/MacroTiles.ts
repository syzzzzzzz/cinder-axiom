import { embedLandmark, type LandmarkId } from './Landmarks';
import { selectRoomBlueprint } from './RoomBlueprints';
import { type MacroPlan, TILE_SIZE, ROOM_TILES_W, ROOM_TILES_H, SHELL_X, SHELL_Y,
  GRID_TILES_W, GRID_TILES_H } from './MacroLayout';
import type { BiomeId } from './Biomes';
import { digest, hash } from './DungeonBackdrop';

export const tx = (c: number) => SHELL_X + c * ROOM_TILES_W;
export const ty = (r: number) => SHELL_Y + r * ROOM_TILES_H;
export const pix = (n: number) => n * TILE_SIZE;
export function compileMacroTiles(plan: MacroPlan, biome: BiomeId, landmarkId?: LandmarkId) {
  const tiles = Array.from({ length: GRID_TILES_H }, () => Array<string>(GRID_TILES_W).fill('#'));
  const seed = digest(plan.seed), blueprintIds: string[] = [];
  for (const c of plan.cells) {
    const ox = tx(c.col), oy = ty(c.row);
    const bp = selectRoomBlueprint(c, biome, hash(c.col, c.row, seed));
    blueprintIds[c.index] = bp.id;
    for (let j = 0; j < 18; j++)
      for (let i = 0; i < 24; i++) tiles[oy + j][ox + i] = bp.rows[j][i];
    for (const [flag, col] of [[2, 23], [8, 0]]) {
      if (!(c.openMask & flag)) continue;
      tiles[oy + 12][ox + col] = '#';
      for (let y = 13; y <= 16; y++) tiles[oy + y][ox + col] = '.';
    }
    if (!(c.openMask & 5)) continue;
    // Run the access shaft through only its 4-column footprint. Offset the half-width
    // landings on alternate lifts, leaving a walk-off on every level for descending.
    const low = c.openMask & 4 ? 17 : 16, high = c.openMask & 1 ? 0 : 1;
    for (let y = high; y <= low; y++) for (let x = 10; x <= 13; x++) {
      const board = y % 3 === 2 && (x < 12) === (((y / 3) | 0) % 2 === 0);
      tiles[oy + y][ox + x] = board ? '=' : '.';
    }
  }
  const landmark = landmarkId ? embedLandmark(tiles, plan, landmarkId) : undefined;
  const s = plan.cells[plan.secret], n = plan.cells[plan.secretNeighbor];
  const side: -1 | 1 = n.col < s.col ? -1 : 1;
  const wx = tx(s.col) + (side < 0 ? 0 : 23), wy = ty(s.row) + 13;
  for (let dy = 0; dy < 4; dy++) {
    tiles[wy + dy][wx] = '#';
    tiles[wy + dy][wx + side] = '.';
    tiles[wy + dy][wx - side] = '.';
  }
  const plugs: { x: number; y: number; width: number }[] = [];
  for (const c of plan.cells) {
    const y = ty(c.row) + 17, ox = tx(c.col);
    for (let x = ox; x < ox + 24; x++) {
      if (tiles[y][x] !== 'B') continue;
      let end = x + 1;
      while (end < ox + 24 && tiles[y][end] === 'B') end++;
      let free = 0;
      const width = end - x;
      if (c.row < 2 && c.index + 4 !== plan.secret) {
        for (let row = 1; row <= 5; row++) for (let i = x; i < end; i++) {
          if (tiles[y + row][i] === '.') free++;
        }
      }
      // Once a suitable receiver has been found remove its ceiling lip. Do not
      // excavate a receiver below a plug whose room was authored as a solid mass.
      const valid = free >= 4 * width && tiles[y + 2]?.slice(x, end).every(v => v === '.');
      for (let i = x; i < end; i++) {
        if (valid) tiles[y + 1][i] = '.';
        else tiles[y][i] = '#';
      }
      if (valid) plugs.push({ x: pix(x), y: pix(y), width: pix(width) });
      x = end - 1;
    }
  }
  return { tiles, blueprintIds, plugs, landmark, secretWall: { x: pix(wx), y: pix(wy), side, width: 16, height: 64 } };
}
