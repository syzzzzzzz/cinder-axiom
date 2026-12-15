import type { SimulationEngine } from '../core/SimulationEngine';
import { AIR, GLASS, ICE, CRYSTAL, PRISM_CRYSTAL, phase, SOLID, POWDER } from '../core/materials';
import { pixelAABBBlocked as blocked } from './Player';
import type { Enemy } from './EnemyBody';
export const hard = (s: SimulationEngine, x: number, y: number) => blocked(s, x, y, 1, 1);
/** Inclusive integer Bresenham; glass, liquid, and airborne particles transmit sight. */
export function enemyLineOfSight(s: SimulationEngine, x: number, y: number, a: number, b: number,
  requireClearShot = false) {
  x = Math.floor(x);
  y = Math.floor(y);
  a = Math.floor(a);
  b = Math.floor(b);
  const dx = Math.abs(a - x),
    dy = -Math.abs(b - y),
    sx = x < a ? 1 : -1,
    sy = y < b ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    if (x < 0 || x >= s.world.width || y < 0 || y >= s.world.height) return false;
    const m = s.world.mat[y * s.world.width + x];
    if (
      m !== AIR &&
      (requireClearShot || (m !== GLASS && m !== ICE && m !== CRYSTAL && m !== PRISM_CRYSTAL)) &&
      (phase[m] === SOLID || phase[m] === POWDER)
    )
      return false;
    if (x === a && y === b) return true;
    const e = 2 * err;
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
export function put(s: SimulationEngine, x: number, y: number, m: number) {
  x = Math.floor(x);
  y = Math.floor(y);
  if (
    x >= 0 &&
    x < s.world.width &&
    y >= 0 &&
    y < s.world.height &&
    s.world.mat[y * s.world.width + x] === AIR
  )
    s.brush(x, y, 0, m);
}
/** Sweep each axis a pixel at a time; only climb if the complete body clears the lip. */
export function moveEnemy(s: SimulationEngine, e: Enemy) {
  for (const axis of ['x', 'y'] as const) {
    const stride = e.stains.movementScale;
    const v = axis === 'x' ? e.vx * stride : e.vy * (e.kind === 'FIRE_WISP' || e.vy < 0 ? stride : 1);
    const n = Math.max(1, Math.ceil(Math.abs(v)));
    for (let i = 0; i < n; i++) {
      let x = e.x + (axis === 'x' ? v / n : 0),
        y = e.y + (axis === 'y' ? v / n : 0);
      if (blocked(s, x, y, e.width, e.height)) {
        let climb = 0;
        if (axis === 'x' && blocked(s, e.x, e.y + 0.95, e.width, e.height))
          for (let h = 1; h <= 3; h++) {
            if (blocked(s, e.x, e.y - h, e.width, e.height)) break;
            if (!blocked(s, x, y - h, e.width, e.height)) {
              climb = h;
              break;
            }
          }
        if (climb) y -= climb;
        else {
          if (axis === 'x') {
            e.lastSide = -Math.sign(v) || e.lastSide;
            e.vx = e.lastSide * Math.abs(e.vx) * 0.5;
            e.turn = 16;
          } else {
            if (v > 3.25) e.hurt(e.kind === 'STONE_TURRET' ? 100 : 9, '环境坠落');
            e.vy = 0;
          }
          break;
        }
      }
      e.x = x;
      e.y = y;
    }
  }
}
