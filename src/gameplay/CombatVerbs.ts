import * as M from '../core/materials';
import type { SimulationEngine } from '../core/SimulationEngine';
import { MIN_BODY, type RigidBody2D } from '../physics/RigidBody2D';
import { impulseParticles } from '../physics/RigidDynamics';
import { looseFooting } from './PlayerFooting';

export interface CombatTarget {
  x: number;
  y: number;
  width: number;
  height: number;
  vx: number;
  vy: number;
  mass?: number;
  readonly dead?: boolean;
  hurt?(amount: number, source: string): void;
}
export type CombatHit<T extends CombatTarget = CombatTarget> =
  (target: T, damage: number, source: '踢击' | '下砸') => void;

const clamp = (v: number, cap: number) => Math.max(-cap, Math.min(cap, v));
const kickable = (m: number) => m === M.ICE || m === M.WOOD || m === M.MAGNET || m === M.COPPER || m === M.METAL;
const blocks = (m: number) => M.properties[m].phase === 'SOLID' || M.phase[m] === M.POWDER;
const REACH = 11, MAX_PROP = 196;
const prop = new Int32Array(MAX_PROP);
const rowOffsets = [0, -1, 1, -2, 2];

/** Admit only a small loose island, never extract part of an anchored column or a connected wall.
 * A solid floor below is allowed. A kicked barrel loses its contents to actual moving oil parcels. */
function looseProp(s: SimulationEngine, i: number, sign: number) {
  const w = s.world, mat = w.mat, kind = mat[i], rigid = s.explosions.rigid;
  if (!rigid || !kickable(kind)) return;
  let n = 1, left = i % w.width, right = left, top = Math.floor(i / w.width), bottom = top;
  prop[0] = i;
  for (let j = 0; j < n; j++) {
    const a = prop[j], x = a % w.width, y = Math.floor(a / w.width);
    if (x <= 0 || y <= 0 || x + 1 >= w.width || y + 1 >= w.height || w.isBedrock(x, y)) return;
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
    if (right - left >= 18 || bottom - top >= 18) return;
    for (let d = 0; d < 4; d++) {
      const b = a + (d === 0 ? 1 : d === 1 ? -1 : d === 2 ? -w.width : w.width);
      if (mat[b] !== kind) {
        if (d !== 3 && M.properties[mat[b]].phase === 'SOLID') return;
        continue;
      }
      const found = prop.indexOf(b);
      if (found >= 0 && found < n) continue;
      if (n === MAX_PROP) return;
      prop[n++] = b;
    }
  }
  if (n < MIN_BODY || rigid.extract(prop, 0, 0, 0, n) < 0) return;
  const body = rigid.bodies[rigid.count - 1];
  if (kind === M.WOOD) {
    for (let y = top + 1; y < bottom; y++) for (let x = left + 1; x < right; x++) {
      const k = y * w.width + x;
      if (mat[k] === M.OIL) s.particles.lift(k, 2.5 * sign, -.8 - (bottom - y) * .08);
    }
  }
  s.dirty.curr.rect(left - 1, top - 1, right + 1, bottom + 1);
  return body;
}

function occupied(b: RigidBody2D, x: number, y: number, width: number) {
  const dx = x + .5 - b.x, dy = y + .5 - b.y;
  if (dx * dx + dy * dy > b.radius * b.radius) return false;
  const i = Math.floor(b.originX + dx * b.cos + dy * b.sin);
  const j = Math.floor(b.originY - dx * b.sin + dy * b.cos);
  return i >= 0 && i < width && b.mask.has(j * width + i);
}

function shoveBody(b: RigidBody2D, x: number, y: number, dir: number) {
  const impulse = Math.min(620, 6 * b.mass), jx = impulse * dir, jy = -.35 * impulse;
  b.vx += jx / b.mass;
  b.vy += jy / b.mass;
  b.omega = clamp(b.omega + ((x - b.x) * jy - (y - b.y) * jx) / b.inertia, .25);
  b.rest = 0;
}

function strike<T extends CombatTarget>(t: T, dx: number, dy: number, magnitude: number,
  damage: number, source: '踢击' | '下砸', hit?: CombatHit<T>) {
  const mass = t.mass ?? t.width * t.height * 1.5;
  const delta = Math.min(5, magnitude / Math.max(1, mass));
  t.vx += dx * delta;
  t.vy += dy * delta;
  if (hit) hit(t, damage, source);
  else t.hurt?.(damage, source);
}

/** Toe sweeps five parallel world-pixel rays. Each ray stops on its first obstruction.
 * Distance is the outer loop so a farther target never wins by array ordering. */
export function sweepKick<T extends CombatTarget>(
  s: SimulationEngine, footX: number, footY: number, dir: number, targets: readonly T[], hit?: CombatHit<T>,
) {
  const w = s.world, bodies = s.explosions.rigid?.bodies;
  let stopped = 0, scattered = false;
  for (let d = 0; d < REACH && stopped !== 31; d++) {
    const x = Math.floor(footX + dir * (d + .5));
    if (x < 0 || x >= w.width) break;
    for (let k = 0; k < rowOffsets.length; k++) {
      if (stopped & (1 << k)) continue;
      const y = Math.floor(footY) + rowOffsets[k], i = y * w.width + x;
      if (y < 0 || y >= w.height || w.isBedrock(x, y)) { stopped |= 1 << k; continue; }
      if (looseFooting(w.mat[i])) {
        stopped |= 1 << k;
        if (s.particles.lift(i, dir * 1.8, -.95 - .12 * (2 - Math.abs(rowOffsets[k])))) {
          scattered = s.changed = true;
        }
        continue;
      }
      if (blocks(w.mat[i])) {
        const body = looseProp(s, i, dir);
        if (!body) { stopped |= 1 << k; continue; }
        shoveBody(body, x + .5, y + .5, dir);
        s.changed = true;
        return true;
      }
      if (bodies) for (const b of bodies) {
        if (!occupied(b, x, y, w.width)) continue;
        shoveBody(b, x + .5, y + .5, dir);
        return true;
      }
      for (const t of targets) {
        if (t.dead || x + 1 <= t.x || x >= t.x + t.width || y + 1 <= t.y || y >= t.y + t.height) continue;
        strike(t, dir, -.38, 460, 9, '踢击', hit);
        return true;
      }
    }
  }
  return scattered;
}

function clearRay(s: SimulationEngine, x: number, y: number, dx: number, dy: number) {
  const w = s.world, steps = Math.ceil(2 * Math.max(Math.abs(dx), Math.abs(dy)));
  for (let i = 0; i <= steps; i++) {
    const tx = Math.floor(x + dx * i / (steps || 1)), ty = Math.floor(y + dy * i / (steps || 1));
    if (tx < 0 || ty < 0 || tx >= w.width || ty >= w.height || blocks(w.mat[ty * w.width + tx])) return false;
  }
  return true;
}

export function slamTargets<T extends CombatTarget>(
  sim: SimulationEngine, x: number, y: number, radius: number, targets: readonly T[], hit?: CombatHit<T>,
) {
  let count = 0;
  for (const t of targets) {
    const dx = t.x + t.width / 2 - x, dy = t.y + t.height / 2 - y, distance = Math.hypot(dx, dy);
    if (t.dead || distance >= radius || !clearRay(sim, x, y, dx, dy)) continue;
    const scale = 1 - distance / radius;
    strike(t, dx / (distance || 1), -.65, 720 * scale, 6 + Math.round(16 * scale), '下砸', hit);
    count++;
  }
  return count;
}

/** Mechanical wave only. No invented fire, fuel ignition or explosion event. */
export function groundImpact(s: SimulationEngine, x: number, y: number, radius: number) {
  const w = s.world, floor = y + 1;
  if (floor >= w.height || floor < 0) return;
  s.airflow.impulse(x, y, radius, 1.3);
  s.explosions.rigid?.radialImpulse(x, y, radius, 1.2);
  impulseParticles(s.particles, x, y, radius, 1.2);
  for (let col = Math.max(0, x - 3); col <= Math.min(w.width - 1, x + 3); col++) {
    if (w.isBedrock(col, floor)) continue;
    const i = floor * w.width + col;
    if (w.mat[i] === M.WOOD) {
      for (let j = 0; j < 4 && floor + j < w.height; j++) {
        const pixel = i + j * w.width;
        if (w.mat[pixel] !== M.WOOD || w.isBedrock(col, floor + j)) break;
        if (!s.particles.lift(pixel, .38 * (col - x), -.8 - j * .1)) break;
        s.recordMaterialAudio('woodBreak', col, floor + j);
      }
    } else if (w.mat[i] === M.ICE || w.mat[i] === M.GLASS || w.mat[i] === M.CRYSTAL) {
      s.explosions.shatter(col, floor, 6);
    }
  }
  s.dirty.curr.rect(x - 10, y - 7, x + 10, floor + 7);
  s.changed = true;
}
