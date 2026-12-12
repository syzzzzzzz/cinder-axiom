import { STONE, W, H } from '../core/materials';
import type { GridWorld } from '../core/GridWorld';
export function drawRect(w: GridWorld, x: number, y: number, ww: number, hh: number, mat: number) {
  const x0 = Math.max(0, x | 0),
    x1 = Math.min(w.width, (x + ww) | 0),
    y0 = Math.max(0, y | 0),
    y1 = Math.min(w.height, (y + hh) | 0);
  for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) w.set(xx, yy, mat);
}
export function drawLine(
  w: GridWorld,
  x: number,
  y: number,
  tx: number,
  ty: number,
  mat: number,
  thickness = 1,
) {
  x |= 0;
  y |= 0;
  tx |= 0;
  ty |= 0;
  const dx = Math.abs(tx - x),
    dy = -Math.abs(ty - y),
    sx = x < tx ? 1 : -1,
    sy = y < ty ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    drawRect(w, x, y, thickness, thickness, mat);
    if (x === tx && y === ty) break;
    const e = err * 2;
    if (e >= dy) {
      err += dy;
      x += sx;
    }
    if (e <= dx) {
      err += dx;
      y += sy;
    }
  }
}
export function drawHollowBox(
  w: GridWorld,
  x: number,
  y: number,
  ww: number,
  hh: number,
  mat: number,
  thickness = 3,
) {
  const t = Math.min(thickness, ww >> 1, hh >> 1);
  drawRect(w, x, y, ww, t, mat);
  drawRect(w, x, y + hh - t, ww, t, mat);
  drawRect(w, x, y + t, t, hh - 2 * t, mat);
  drawRect(w, x + ww - t, y + t, t, hh - 2 * t, mat);
}
export function fillCircle(w: GridWorld, x: number, y: number, r: number, mat: number) {
  for (let j = Math.max(0, Math.ceil(y - r)); j <= Math.min(w.height - 1, y + r); j++)
    for (let i = Math.max(0, Math.ceil(x - r)); i <= Math.min(w.width - 1, x + r); i++)
      if ((i - x) ** 2 + (j - y) ** 2 <= r * r) w.set(i, j, mat);
}

// Retain the original 14-cell collision shell. The decorative pass needs the completed mechanism geometry.
export function puzzleBackdrop(w: GridWorld, _level: number) {
  drawHollowBox(w, 0, 0, W, H, STONE, 14);
}
