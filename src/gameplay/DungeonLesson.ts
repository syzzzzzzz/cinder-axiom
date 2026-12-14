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
      const m = w.mat[y * w.width + x + dx];
      if (m === M.AIR || m === M.SPARK || M.phase[m] !== M.SOLID) return false;
      for (let dy = 1; dy <= 18; dy++) if (w.mat[(y - dy) * w.width + x + dx] !== M.AIR) return false;
    }
    return true;
  };
  for (let dy = 0; dy <= 19; dy++) for (const dir of [1, -1]) for (let dx = 40; dx <= 81; dx++) {
    const x = Math.floor(p.x + dir * dx - (dir < 0 ? WIDTH : 0)), y = Math.floor(p.y + 12 + dy);
    if ((d.tower.chests ?? []).some(q => q.x >= x - 8 && q.x <= x + WIDTH + 8 && Math.abs(q.y - y) < 22)) continue;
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
type LessonAction = 'fill' | 'cast';
let lessonKey: (action: LessonAction) => string = a => a === 'fill' ? 'G' : 'C';
export function bindLessonKeys(resolve: typeof lessonKey) { lessonKey = resolve; }

type LessonPrompt = { x: number; y: number; action?: LessonAction; text: string };
const props: readonly LessonPrompt[] = [
  { x: 5, y: -4, action: 'fill', text: '瞄向油槽，灌装油' },
  { x: 17, y: -5, action: 'fill', text: '瞄向浅槽，灌装盐水' },
  { x: 30, y: -5, text: '磁铁会吸引含铁微粒' },
  { x: 39, y: -9, action: 'cast', text: '瞄向细木撑，试试施法' },
];

/** Choose just the nearest real prop, and stop prompting when its material was removed. */
export function firstLessonPrompt(d: DungeonLab): string | undefined {
  const l = lessons.get(d), p = d.wizard.player;
  if (!l || p.dead || d.run.state !== 'playing' || d.overExit || d.chestNearby >= 0) return;
  let target: LessonPrompt | undefined, dist = 13 * 13;
  for (const q of props) {
    const r = (p.x + 3 - l.x - q.x) ** 2 + (p.y + 10 - l.y - q.y) ** 2;
    if (r >= dist) continue;
    const w = d.sim.world, i = (l.y - 1) * w.width + l.x + q.x;
    const expected = q.x === 5 ? M.OIL : q.x === 17 ? M.BRINE : q.x === 30 ? M.MAGNET : M.WOOD;
    if (w.mat[i] !== expected) continue;
    target = q; dist = r;
  }
  return target ? (target.action ? '[' + lessonKey(target.action) + '] ' : '') + target.text : undefined;
}

export function drawFirstLesson(d: DungeonLab, c: CanvasRenderingContext2D) {
  const line = firstLessonPrompt(d);
  if (!line) return;
  c.save();
  c.font = '8px system-ui';
  c.textAlign = 'center';
  const half = Math.ceil(c.measureText(line).width / 2) + 5, p = d.wizard.player, cam = d.camera;
  const x = Math.max(cam.x + half + 3, Math.min(cam.x + cam.width - half - 3, p.x + 3));
  const y = Math.max(cam.y + 25, p.y - 9);
  c.fillStyle = '#151424ed'; c.fillRect(x - half, y - 9, half * 2, 12);
  c.fillStyle = '#f7e1ad'; c.fillText(line, x, y);
  c.restore();
}

export function canReselectStarter(d: DungeonLab) {
  const p = d.wizard.player, q = d.layout?.spawn;
  return !!q && d.run.floor === 1 && d.run.state === 'playing' && !d.wizard.wands.casts && !d.picked &&
    !d.run.kills && Math.hypot(q.x - p.x, q.y - p.y) < 80;
}
