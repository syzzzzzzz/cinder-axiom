import type { SimulationEngine } from '../core/SimulationEngine';
import { ACID, ACID_GAS, AIR, ASH, CRYSTAL, density, ICE, ROCK, SMOKE } from '../core/materials';
import type { Enemy } from './EnemyBody';
import { pixelAABBBlocked } from './Player';
import { drawEnemySprites } from './EnemySprites';
import { classifyPhysicalHit } from './PhysicalCriticals';

export type DeathCause = 'impact' | 'brittle' | 'acid' | 'arc' | 'crush' | 'boss';
type Packet = {
  cause: DeathCause;
  sprite: Enemy[];
  x: number; y: number; vx: number; vy: number;
  width: number; height: number; age: number; collided: boolean;
  used: number; size: number; crystalFuse?: number;
};

// One slot is reserved independently for the boss. Normal actors retain their admission
// slot until their matter has entered the world. Plain records survive the dungeon graph.
export const DEATH_LIMIT = 256;
export function deathJournal() {
  return {
    active: [] as Packet[], free: [] as Packet[],
    bossAge: -1, bossX: 0, bossY: 0, bossWaves: 0,
    admitted: 0, emitted: 0, admittedMass: 0, emittedMass: 0, collisions: 0, blocked: 0,
  };
}
type Journal = ReturnType<typeof deathJournal>;

export function deathCauseOf(e: Enemy): DeathCause {
  if (e.brittleExecution) return 'brittle';
  const source = e.fatalSource;
  if (/坍塌|下砸|刚体砸击|断链|落石|压碎/.test(source)) return 'crush';
  if (/腐蚀|酸/.test(source) || e.fatalProjectile === 'ACID_FLASK') return 'acid';
  const hit = classifyPhysicalHit(source, e.fatalProjectile);
  if (hit === 'arc' || hit === 'flux' || source === 'WET_CRIT') return 'arc';
  return 'impact';
}
function material(d: Packet, i: number) {
  switch (d.cause) {
    case 'impact':
      if (d.crystalFuse !== undefined && i < 4) return CRYSTAL;
      return i % 3 === 2 ? ASH : ROCK;
    case 'brittle': return ICE;
    case 'arc': return ASH;
    case 'acid': return i % 3 === 1 ? ACID_GAS : ACID;
    case 'crush': return i % 3 === 2 ? SMOKE : ROCK;
    case 'boss': return CRYSTAL;
  }
}

function admit(j: Journal, x: number, y: number, enemy?: Enemy) {
  const p: Packet = j.free.pop() ?? {
    cause: 'boss', sprite: [], x, y, vx: 0, vy: 0, width: 0, height: 0,
    age: 0, collided: false, used: 0, size: 0,
  };
  p.cause = enemy ? deathCauseOf(enemy) : 'boss';
  p.width = enemy?.width ?? 36;
  p.height = enemy?.height ?? 36;
  p.size = enemy ? Math.min(16, Math.ceil(p.width * p.height / 6)) : 32;
  p.age = p.used = 0;
  p.collided = false;
  // Replace four packets, never append a second death, explosion or loot roll.
  p.crystalFuse = p.cause === 'impact' && enemy?.secondaryTrait === '裂晶亡语' &&
    !enemy.stains.corroded ? 30 : undefined;
  p.x = x; p.y = y;
  p.vx = enemy?.vx ?? 0; p.vy = enemy?.vy ?? 0;
  if (enemy) {
    enemy.fuse = -1; enemy.charge = enemy.flash = 0;
    p.sprite.push(enemy);
  }
  j.admitted += p.size;
  for (let i = 0; i < p.size; i++) j.admittedMass += density[material(p, i)];
  j.active.push(p);
}

export function admitEnemy(j: Journal, e: Enemy) {
  admit(j, e.x + e.width / 2, e.y + e.height / 2, e);
}

export function admitBoss(j: Journal, x: number, y: number) {
  if (j.bossWaves !== 0 || !Number.isFinite(x + y)) return false;
  j.bossAge = 0; j.bossWaves = 1;
  j.bossX = x; j.bossY = y;
  admit(j, x, y);
  return true;
}

// Sweep in subpixel increments on both axes. A horizontal strike while grounded
// must still travel tangentially instead of immediately hitting its starting floor.
function travel(p: Packet, s: SimulationEngine) {
  const x0 = p.x - p.width / 2, y0 = p.y - p.height / 2;
  const resting = p.vy === 0 && pixelAABBBlocked(s, x0, y0 + .18, p.width, p.height);
  if (resting && Math.abs(p.vx) < .1) return true;
  if (!resting) p.vy = Math.min(9, p.vy + .17);
  p.vx *= resting ? .92 : .994;
  const n = Math.max(1, Math.ceil(2 * Math.max(Math.abs(p.vx), Math.abs(p.vy))));
  for (let k = 0; k < n; k++) {
    const x = p.x + p.vx / n, y = p.y + p.vy / n;
    if (pixelAABBBlocked(s, x - p.width / 2, y - p.height / 2, p.width, p.height)) return true;
    p.x = x; p.y = y;
  }
  return false;
}

function outlet(s: SimulationEngine, p: Packet, m: number) {
  const w = s.world, width = p.width, height = p.height;
  const left = Math.floor(p.x - width / 2), top = Math.floor(p.y - height / 2);
  const gas = m === ACID_GAS || m === SMOKE;
  const row = gas ? 0 : p.cause === 'acid' ? Math.min(height - 1, Math.floor(height * p.used / p.size)) :
    p.cause === 'crush' ? height - 1 : Math.floor(height / 2);
  const start = row * width + ((p.used * 7 + (width >> 1)) % width);
  for (let k = 0; k < width * height; k++) {
    const cell = (start + k) % (width * height);
    const x = left + cell % width, y = top + Math.floor(cell / width);
    if (x < 0 || y < 0 || x >= w.width || y >= w.height || w.isBedrock(x, y)) continue;
    const i = y * w.width + x;
    if (w.mat[i] === AIR) return i;
  }
  return -1;
}

function release(s: SimulationEngine, p: Packet, m: number) {
  const particles = s.particles, w = s.world;
  const gas = m === ACID_GAS || m === SMOKE;
  if (!gas && particles.count >= particles.budget) return false;
  const i = outlet(s, p, m);
  if (i < 0) return false;
  const x = i % w.width, y = Math.floor(i / w.width);
  if (!s.brush(x, y, 0, m) || w.mat[i] !== m) return false;
  if (gas) {
    // Hot vapour rises under the existing density law; once cool it sinks like ambient acid fog.
    if (m === ACID_GAS) w.temp[i] = 165;
    s.airflow.wake(x, y, m === SMOKE ? (p.used & 1 ? -1 : 1) : 0, -1.25);
    return true;
  }
  const t = p.used * 2.39996323, side = p.used & 1 ? -1 : 1;
  let vx = Math.cos(t) * 4.9, vy = Math.sin(t) * 4.9;
  switch (p.cause) {
    case 'acid': vx *= .16; vy = 1.6; break;
    case 'arc': vx *= .32; vy *= .35; w.temp[i] = 420; w.colorRGBA[i] = 0xff30292c; break;
    case 'crush': vx = side * (4 + p.used % 3); vy = -.5 - (p.used % 4) * .21; break;
    case 'impact': vx += p.vx * .24; vy += p.vy * .24; break;
    case 'boss': vy = -2.4 - Math.abs(vy); break;
  }
  // Two shallow pairs. Existing swept shard contacts handle cover and friendly fire.
  if (p.crystalFuse !== undefined && m === CRYSTAL) {
    vx = side * (p.used < 2 ? 4 : 3.5);
    vy = p.used < 2 ? -.4 : -2;
  }
  // If the pool rejects a previously admitted cell, it is already a valid grid parcel.
  particles.lift(i, vx, vy);
  if ((p.cause === 'arc' || p.cause === 'impact') && p.used % 2 === 0 &&
    particles.count < particles.budget) particles.spark(x + .5, y + .5, vx * .7, -2.2, 18);
  return true;
}

export function advanceDeaths(j: Journal, s: SimulationEngine) {
  let n = 0, budget = 128;
  for (const p of j.active) {
    if (p.cause === 'impact' && !p.collided && travel(p, s)) {
      p.collided = true;
      j.collisions++;
    }
    if (p.collided && p.crystalFuse) {
      p.crystalFuse--;
      p.age++;
      j.active[n++] = p;
      continue;
    }
    const target = p.cause === 'boss' ? (p.age < 3 ? 10 : p.age < 6 ? 21 : 32) :
      p.cause === 'acid' ? Math.min(p.size, (1 + (p.age >> 1)) * 2) :
      (p.cause === 'impact' && !p.collided || p.cause === 'arc' && p.age < 5) ? 0 : p.size;
    while (budget && p.used < target) {
      const m = material(p, p.used);
      if (!release(s, p, m)) { j.blocked++; break; }
      budget--;
      j.emittedMass += density[m];
      p.used++; j.emitted++;
    }
    p.age++;
    if (p.used < p.size || (p.cause === 'crush' && p.age < 4)) j.active[n++] = p;
    else { p.sprite.length = 0; j.free.push(p); }
  }
  j.active.length = n;
  if (j.bossAge >= 0) {
    if (++j.bossAge >= 9) j.bossAge = -1;
    else if (j.bossAge % 3 === 0) j.bossWaves++;
  }
}

export function drawDeaths(j: Journal, ctx: CanvasRenderingContext2D, tick: number) {
  for (const p of j.active) {
    if (!p.sprite.length) continue;
    const x = Math.floor(p.x), y = Math.floor(p.y), h = p.height >> 1;
    ctx.save();
    if (p.collided && p.crystalFuse !== undefined && !p.used) {
      const gap = 1 + Math.ceil(p.crystalFuse / 3);
      ctx.fillStyle = '#180f27'; ctx.fillRect(x - 5, y - 5, 11, 11);
      ctx.fillStyle = '#c5ecff'; ctx.fillRect(x - 4, y - 1, 9, 3); ctx.fillRect(x - 1, y - 4, 3, 9);
      ctx.fillStyle = '#ffb369';
      ctx.fillRect(x - gap - 5, y - 4, 2, 9); ctx.fillRect(x + gap + 4, y - 4, 2, 9);
    } else if (p.cause === 'arc' && p.age <= 5) {
      ctx.fillStyle = p.age % 2 ? '#85ecff' : '#fffefa';
      ctx.fillRect(x - 1, y - h, 3, 3);
      ctx.fillRect(x, y - h + 2, 1, p.height - 2);
      for (let a = 0; a < 3; a++) ctx.fillRect(x - 2, y - h + 3 + a * 2, 5, 1);
    } else {
      const e = p.sprite[0];
      ctx.translate(x, y);
      if (p.cause === 'impact' && !p.collided) ctx.rotate(Math.atan(p.vx * .12));
      if (p.cause === 'acid') {
        ctx.beginPath(); ctx.rect(-p.width, -h + p.height * p.used / p.size, p.width * 2, p.height); ctx.clip();
      }
      if (p.cause === 'crush') { ctx.translate(0, h - 1); ctx.scale(1.4, .2); }
      ctx.translate(-Math.floor(e.x + e.width / 2), -Math.floor(e.y + e.height / 2));
      drawEnemySprites(ctx, tick, p.sprite, true);
    }
    ctx.restore();
  }
}
