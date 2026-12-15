import type { SimulationEngine } from '../core/SimulationEngine';
import { AIR, ASH, CHARCOAL, POWDER, SOLID, SPARK, WOOD, phase } from '../core/materials';

export const MAX_STEP_UP = 6;
export const PIXEL_EPSILON = 1e-6;
export const lastTouchedPixel = (origin: number, size: number) => Math.floor(origin + size - PIXEL_EPSILON);

type Platform = { x: number; y: number; width: number; height: number };
type WorldHost = Pick<SimulationEngine, 'world'>;
// Sparse wood-only index; destroying a board immediately invalidates its collision.
const platforms = new WeakMap<SimulationEngine['world'], Map<number, number>>();

export function registerOneWayPlatforms(world: SimulationEngine['world'], rects: readonly Platform[]) {
  const cells = new Map<number, number>();
  for (const r of rects)
    for (let y = r.y; y < r.y + r.height; y++)
      for (let x = r.x; x < r.x + r.width; x++) cells.set(y * world.width + x, r.y);
  platforms.set(world, cells);
}

/** Burn residue stays in the solver (heat, ignition and settling), but cannot support a body or pin a coin. */
export function blocksBody(material: number) {
  if (material === AIR || material === SPARK || material === ASH || material === CHARCOAL) return false;
  return phase[material] === SOLID || phase[material] === POWDER;
}

export function pixelAABBBlocked(
  s: WorldHost, x: number, y: number, width: number, height: number, previousBottom?: number,
) {
  const world = s.world, oneWay = platforms.get(world);
  const l = Math.floor(x), t = Math.floor(y);
  const r = lastTouchedPixel(x, width), b = lastTouchedPixel(y, height);
  if (!Number.isFinite(l + t + r + b) || l < 0 || t < 0 || r >= world.width || b >= world.height)
    return true;
  for (let j = t; j <= b; j++)
    for (let i = l; i <= r; i++) {
      const idx = j * world.width + i, m = world.mat[idx];
      if (m === WOOD && previousBottom !== undefined && oneWay) {
        const surface = oneWay.get(idx);
        if (surface !== undefined && previousBottom > surface + PIXEL_EPSILON) continue;
      }
      if (blocksBody(m)) return true;
    }
  return false;
}

/** The horizontal substep is already swept to <= .5 px; raise through each intervening row first. */
export function stepUpHeight(
  s: WorldHost, x: number, y: number, nx: number, width: number, height: number, bottom = y + height,
) {
  if (!pixelAABBBlocked(s, x, y + .16, width, height, bottom)) return 0;
  for (let rise = 1; rise <= MAX_STEP_UP; rise++) {
    const ny = y - rise;
    if (pixelAABBBlocked(s, x, ny, width, height, bottom)) return 0;
    if (pixelAABBBlocked(s, nx, ny, width, height, bottom)) continue;
    if (pixelAABBBlocked(s, nx, ny + .16, width, height, bottom)) return rise;
  }
  return 0;
}

export type RecoveryPose = { x: number; y: number };
type Body = RecoveryPose & { width: number; height: number; facing: number };

function canEscape(s: WorldHost, p: Body, x: number, y: number) {
  const w = p.width, h = p.height;
  return !pixelAABBBlocked(s, x, y, w, h) && (
    !pixelAABBBlocked(s, x, y - 1, w, h) || !pixelAABBBlocked(s, x - 1, y, w, h) ||
    !pixelAABBBlocked(s, x + 1, y, w, h) || !pixelAABBBlocked(s, x, y + 1, w, h)
  );
}

function clearanceNear(s: WorldHost, p: Body, radius: number): RecoveryPose | undefined {
  let best: RecoveryPose | undefined, distance = radius * radius, preference = Infinity;
  const { x, y, facing } = p, bx = Math.floor(x), by = Math.floor(y);
  function offer(i: number, j: number) {
    const dx = i - x, dy = j - y, d2 = dx * dx + dy * dy;
    const rank = (dy < 0 ? 0 : dy === 0 ? 3 : 6) + (dx * facing > 0 ? 2 : dx === 0 ? 1 : 0);
    if (d2 > distance + PIXEL_EPSILON || Math.abs(d2 - distance) <= PIXEL_EPSILON && rank >= preference ||
        !canEscape(s, p, i, j)) return;
    best = { x: i, y: j };
    distance = d2;
    preference = rank;
  }
  // Pure-axis separation normally retains the floating coordinate on the other axis.
  for (let r = 0; r <= radius; r++) {
    if ((r - 1) * (r - 1) > distance && r > 1) break;
    offer(bx + r, y); offer(bx - r, y); offer(x, by - r); offer(x, by + r);
    for (let k = -r; k <= r; k++) {
      offer(bx + k, by - r); offer(bx + k, by + r);
      if (k !== -r && k !== r) { offer(bx - r, by + k); offer(bx + r, by + k); }
    }
  }
  return best;
}

/** Only a completely buried actor gets emergency clearance. Never open a locked shell or mine a normal wall. */
function breathingPocket(s: SimulationEngine, p: Body): RecoveryPose {
  const world = s.world, w = world.width, h = world.height;
  const mx = Math.floor(w / 2), my = Math.floor(h / 2);
  let minX = 0, minY = 0, maxX = w - 1, maxY = h - 1;
  while (minX < mx && world.isBedrock(minX, my)) minX++;
  while (minY < my && world.isBedrock(mx, minY)) minY++;
  while (maxX > mx && world.isBedrock(maxX, my)) maxX--;
  while (maxY > my && world.isBedrock(mx, maxY)) maxY--;
  const x = Math.max(minX, Math.min(maxX - p.width + 1, Math.round(p.x)));
  const y = Math.max(minY, Math.min(maxY - p.height + 1, Math.round(p.y)));
  const roomLeft = x - minX, roomRight = maxX - (x + p.width - 1);
  const preferLeft = p.facing > 0;
  const side = roomLeft >= 4 && (preferLeft || roomRight < 4) || roomRight === 0 ? -1 : 1;
  const bx = x + side * 4;
  const lx = Math.max(minX, Math.min(x, bx));
  const rx = Math.min(maxX, Math.max(x, bx) + p.width - 1);
  const up = Math.min(4, y - minY);
  const top = y - up, bottom = Math.min(maxY, y + p.height + (4 - up) - 1);
  for (let j = top; j <= bottom; j++)
    for (let i = lx; i <= rx; i++) {
      if (world.isBedrock(i, j) || !blocksBody(world.mat[i + j * w])) continue;
      world.set(i, j, AIR);
      s.dirty.paint(i, j);
      s.changed = true;
    }
  return { x, y };
}

/** Smallest displacement within 16 px; safe backward eject or wider search before carving a last-resort pocket. */
export function recoverPlayerPose(s: SimulationEngine, p: Body, safeX: number, safeY: number): RecoveryPose {
  const near = clearanceNear(s, p, 16);
  if (near) return near;
  if (Number.isFinite(safeX + safeY) && Math.hypot(p.x - safeX, p.y - safeY) <= 72 && canEscape(s, p, safeX, safeY))
    return { x: safeX, y: safeY };
  const wider = clearanceNear(s, p, 40);
  if (wider) return wider;
  // A last-known navigable pose beats sealing the player into a tiny air bubble
  // when a collapse covers the whole local search radius. Never use a stale solid pose.
  if (Number.isFinite(safeX + safeY) && canEscape(s, p, safeX, safeY)) return { x: safeX, y: safeY };
  return breathingPocket(s, p);
}
