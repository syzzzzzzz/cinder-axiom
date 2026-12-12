import * as M from '../core/materials';
import type { DungeonLab } from './DungeonLab';

export interface Lesson { x: number; y: number; width: number }
const lessons = new WeakMap<DungeonLab, Lesson>();
export const lessonFor = (d: DungeonLab) => lessons.get(d);
export function restoreLesson(d: DungeonLab, state: Lesson | undefined) {
  if (state) lessons.set(d, state);
}
const WIDTH = 43;
/** An open micro-room at a reachable, clear shoulder of the real starting platform. */
export function placeFirstLesson(d: DungeonLab) {
  lessons.delete(d);
  if (d.run.floor !== 1 || !d.tower?.grammar || d.run.isSandboxed) return;
  const w = d.sim.world, p = d.layout.spawn;
  const inspect = (x: number, y: number) => {
    if (x < 4 || x + WIDTH >= w.width - 4 || y < 31 || y >= w.height - 31) return false;
    for (let dx = 0; dx < WIDTH; dx++) {
      if (M.phase[w.mat[y * w.width + x + dx]] !== M.SOLID) return false;
      for (let dy = 1; dy <= 18; dy++) if (w.mat[(y - dy) * w.width + x + dx] !== M.AIR) return false;
    }
    return true;
  };
  for (let dy = 0; dy <= 14; dy++) for (const dir of [1, -1]) for (let dx = 11; dx <= 61; dx++) {
    const x = Math.floor(p.x + dir * dx - (dir < 0 ? WIDTH : 0)), y = Math.floor(p.y + 12 + dy);
    if (!inspect(x, y)) continue;
    const rect = (a: number, b: number, wi: number, hi: number, m: number) => {
      for (let j = 0; j < hi; j++) for (let i = 0; i < wi; i++) w.set(x + a + i, y + b + j, m, true);
    };
    // Two shallow open troughs, conductive foot contacts and an isolated 24-cell magnet.
    rect(0, -4, 1, 4, M.STONE); rect(9, -4, 1, 4, M.STONE);
    rect(1, -2, 8, 2, M.OIL);
    rect(12, -4, 1, 4, M.COPPER); rect(22, -4, 1, 4, M.COPPER);
    rect(13, -2, 9, 2, M.BRINE);
    rect(28, -4, 6, 4, M.MAGNET);
    // A thin wood brace actually carries stone. The low 4×7 span is passable from above.
    rect(39, -5, 1, 5, M.WOOD); rect(36, -9, 7, 4, M.STONE);
    d.gear.items.push({ kind: 'bottle', bottle: 'OIL', x: x + 25, y: y - 3, price: 0 });
    lessons.set(d, { x, y, width: WIDTH });
    return;
  }
}
export function drawFirstLesson(d: DungeonLab, c: CanvasRenderingContext2D) {
  const l = lessons.get(d);
  if (!l) return;
  const p = d.wizard.player;
  if (Math.abs(p.x - l.x - 20) > 63 || Math.abs(p.y - l.y) > 31) return;
  c.save();
  c.font = '7px system-ui';
  c.fillStyle = '#ffe2a2';
  c.fillText('油火 · 盐水导电 · 磁铁 · 木撑', l.x - 8, l.y - 23);
  c.fillStyle = '#d0e9f0';
  const hint = 'G 灌装  V 倒  T 抛  F 踢  X 下砸  ⇧ 翻滚';
  c.fillText(hint, l.x - 20, l.y - 14);
  c.restore();
}
