import type { GridWorld } from '../core/GridWorld';
import { AIR, SOLID, SPARK, STONE, phase } from '../core/materials';
import type { TowerRect } from './TowerGen';

type Point = { x: number; y: number };
type Cells = (mat: number) => boolean;
const air: Cells = mat => mat === AIR;
const floor: Cells = mat => mat !== AIR && mat !== SPARK && phase[mat] === SOLID;
export const LANDING_W = 6, LANDING_H = 12, RUNWAY = 28, LOBBY_HEADROOM = 10;
const ADJACENT = 8;

function all(w: GridWorld, x: number, y: number, width: number, height: number, match: Cells) {
  if (x < 0 || y < 0 || x + width > w.width || y + height > w.height) return false;
  for (let j = y; j < y + height; j++) for (let i = x; i < x + width; i++) {
    if (!match(w.mat[j * w.width + i])) return false;
  }
  return true;
}

/** Integer top-left pose, full head/body clearance, and a level solid bearing edge. */
export function standableLanding(w: GridWorld, x: number, y: number) {
  return Number.isInteger(x) && Number.isInteger(y) && all(w, x, y, LANDING_W, LANDING_H, air) &&
    all(w, x, y + LANDING_H, LANDING_W, 1, floor);
}

export function spawnRunway(w: GridWorld, p: Point) {
  const standable = standableLanding(w, p.x, p.y);
  const headroom = standable && all(w, p.x, p.y - LOBBY_HEADROOM, LANDING_W, LOBBY_HEADROOM, air);
  function clear(dir: number) {
    if (!headroom) return 0;
    let n = 0;
    for (let i = 1; i <= RUNWAY; i++) {
      const x = p.x + dir * i;
      if (!standableLanding(w, x, p.y) || !all(w, x, p.y - LOBBY_HEADROOM, LANDING_W, LOBBY_HEADROOM, air)) break;
      n = i;
    }
    return n;
  }
  const left = clear(-1), right = clear(1);
  return { standable, headroom, left, right, valid: left === RUNWAY && right === RUNWAY };
}

function writeApron(w: GridWorld, x: number, y: number, width: number, foot: number) {
  for (let j = y; j < foot; j++) for (let i = x; i < x + width; i++) {
    if (w.mat[j * w.width + i] !== AIR) w.set(i, j, AIR);
  }
  // Keep naturally solid support. Repair only gaps with a breakable 4 px stone lip.
  for (let j = foot; j < foot + 4; j++) for (let i = x; i < x + width; i++) {
    if (!floor(w.mat[j * w.width + i])) w.set(i, j, STONE);
  }
}

export function lobbyApron(p: Point) {
  return { x: p.x - RUNWAY, y: p.y - LOBBY_HEADROOM, width: LANDING_W + RUNWAY * 2,
    height: LOBBY_HEADROOM + LANDING_H + 4 };
}

export function buildSpawnRunway(w: GridWorld, p: Point, foot: number) {
  p.y = foot - LANDING_H;
  const a = lobbyApron(p);
  writeApron(w, a.x, a.y, a.width, foot);
  return a;
}

export function exitLanding(w: GridWorld, portal: TowerRect) {
  const x = Math.floor(portal.x + portal.width / 2) - LANDING_W / 2;
  const y = portal.y + portal.height - LANDING_H;
  return standableLanding(w, x, y) &&
    standableLanding(w, x - ADJACENT, y) && standableLanding(w, x + ADJACENT, y) &&
    all(w, portal.x, portal.y, portal.width, portal.height, air) &&
    all(w, x - ADJACENT, y + LANDING_H, LANDING_W + ADJACENT * 2, 1, floor);
}

export function portalAtLanding(portal: TowerRect, pose: Point): TowerRect {
  return { ...portal, x: pose.x - Math.floor(portal.width / 2), y: pose.y - portal.height };
}

export function exitApron(portal: TowerRect) {
  const cx = Math.floor(portal.x + portal.width / 2), width = Math.max(portal.width, LANDING_W + 2 * ADJACENT);
  return { x: cx - Math.floor(width / 2), y: portal.y, width, height: portal.height + 4 };
}

/** The approach is already reachable. Cut only a shallow dressing lip, never a new path across liquid/devices. */
export function dressExitApron(w: GridWorld, portal: TowerRect) {
  const a = exitApron(portal), foot = portal.y + portal.height;
  if (a.x < 0 || a.y < 0 || a.x + a.width > w.width || a.y + a.height > w.height) return false;
  let trim = 0;
  for (let y = a.y; y < a.y + a.height; y++) for (let x = a.x; x < a.x + a.width; x++) {
    if (w.isBedrock(x, y)) return false;
    const m = w.mat[y * w.width + x];
    if (m === AIR) continue;
    if (!floor(m)) return false;
    if (y < foot && ++trim > 36) return false;
  }
  writeApron(w, a.x, a.y, a.width, foot);
  return exitLanding(w, portal);
}

export function assertBossLandings(w: GridWorld, spawn: Point, portals: readonly TowerRect[]) {
  if (!spawnRunway(w, spawn).valid || !portals.every(p => exitLanding(w, p))) {
    throw Error('首领大厅的出生或出口落脚点不可站立');
  }
}
