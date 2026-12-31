import * as M from '../core/materials';
import type { DungeonLab } from './DungeonLab';

export interface Lesson { x: number; y: number; width: number }
const lessons = new WeakMap<DungeonLab, Lesson>();
export const lessonFor = (d: DungeonLab) => lessons.get(d);
export function restoreLesson(d: DungeonLab, state: Lesson | undefined) {
  if (state) lessons.set(d, state);
}
const WIDTH = 43;
export const STEP_X = 34, CASK_X = 54, CASK_W = 14;

// On the new flat approach a 2px skid and 3px lid are walkable. A missed shot passes above;
// aiming down either lights the wood or cuts through it to spill a few real drops of oil.
function placePracticeCrate(d: DungeonLab) {
  const w = d.sim.world, p = d.layout.spawn;
  const dir=d.tower?.openingDirection??1,foot=Math.floor(p.y)+12;
  const at=(offset:number)=>Math.floor(p.x)+(dir===1?offset:5-offset);
  const x = dir===1?at(CASK_X):at(CASK_X+CASK_W-1);
  for (let dy = 1; dy <= 5; dy++) for (let dx = 0; dx < CASK_W; dx++) {
    if (w.mat[(foot - dy) * w.width + x + dx] !== M.AIR) return false;
  }
  for (let dy = 1; dy <= 5; dy++) for (let dx = 0; dx < CASK_W; dx++) {
    if (dy > 2 && (dx < 3 || dx > 10)) continue;
    // Leave a vent directly over the oil so a glancing impact lights the contents, not just the lid.
    if (dy === 5 && dx >= 4 && dx <= 9) continue;
    const oil = dx >= 4 && dx <= 9 && dy >= 2 && dy <= 4;
    const a = x + dx, b = foot - dy;
    w.set(a, b, oil ? M.OIL : M.WOOD, true);
    if (!oil) {
      const hoop = dx === 3 || dx === 10;
      w.colorRGBA[b*w.width+a] = hoop ? 0xff619bee : dy === 5 ? 0xff3684da : 0xff26399c;
    }
  }
  // A low, walkable threshold just beyond the 28 px + body-width clear runway. This is
  // part of the landing, not a tutorial-only collision mask: it also works on revisits.
  for (let i = 0; i < 5; i++) for (let j = 0; j < 2; j++) {
    const a=at(STEP_X+i),b=foot-1-j;
    if (w.mat[b * w.width + a] !== M.AIR) continue;
    w.set(a, b, M.STONE, true);
    w.colorRGBA[b * w.width + a] = j ? 0xff8bc5ee : 0xff465377;
  }
  return true;
}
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
  // The older optional chemistry lesson fits behind the player, never across the combat lane.
  const direction=d.tower.openingDirection??1;
  const sides=d.tower.encounters?.length&&placePracticeCrate(d)?[-direction]:[direction,-direction];
  for (let dy = 0; dy <= 19; dy++) for (const dir of sides) for (let dx = 40; dx <= 81; dx++) {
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

export function canReselectStarter(d: DungeonLab) {
  const p = d.wizard.player, q = d.layout?.spawn;
  return !!q && d.run.floor === 1 && d.run.state === 'playing' && !d.wizard.wands.casts && !d.picked &&
    d.wizard.wands.slots.length === 2 && !d.run.parts?.recovered.length && !d.run.ascension.level && !d.run.kills &&
    (!d.run.openingRecipe || d.run.anvil.bottles[d.run.openingRecipe.bottle] > 0) &&
    Math.hypot(q.x - p.x, q.y - p.y) < 80;
}
