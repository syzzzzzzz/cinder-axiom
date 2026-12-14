import { emitDiscovery } from '../progression/DiscoverySignals';
import type { SimulationEngine } from '../core/SimulationEngine';
import * as M from '../core/materials';
import { type Player, pixelAABBBlocked as blocked } from './Player';
import type { Enemy } from './EnemyBody';
import { hard, enemyLineOfSight, put } from './EnemyTerrain';

export type TacticalCue = 'stone' | 'frost' | 'hiss';
type Clod = { x: number; y: number; vx: number; vy: number; ticks: number; seal:boolean };
const spell = {
  MASON_GOLEM: { tell: 39, range: 130, cue: 'stone' },
  FROST_MOTH: { tell: 33, range: 90, cue: 'frost' },
  ACID_CARRIER: { tell: 36, range: 46, cue: 'hiss' },
} as const;
export const isTactical = (e: Enemy): e is Enemy & { kind: keyof typeof spell } =>
  Object.prototype.hasOwnProperty.call(spell, e.kind);

function acidSpray(s: SimulationEngine, x: number, y: number, side: number, burst: boolean) {
  const count = burst ? 160 : 38, radius = burst ? 36 : 24;
  for (let i = 0; i < count; i++) {
    const angle = burst ? i * 2.39996 : ((i % 11) - 5) * 0.075;
    const dx = Math.cos(angle) * side, dy = Math.sin(angle), r = radius * Math.sqrt((i + 1) / count);
    const xx = Math.floor(x + dx * r), yy = Math.floor(y + dy * r);
    if (xx < 0 || yy < 0 || xx >= s.world.width || yy >= s.world.height ||
      s.world.mat[yy * s.world.width + xx] !== M.AIR || !enemyLineOfSight(s, x, y, xx, yy)) continue;
    put(s, xx, yy, M.ACID);
    if (i & 1) s.particles.lift(yy * s.world.width + xx, dx * 2.1, dy * 1.4 - 0.25);
  }
}
function coldFan(s: SimulationEngine, x: number, y: number) {
  const w = s.world;
  for (let d = 1; d <= 52; d++) {
    const yy = Math.floor(y + d), spread = Math.floor(2 + 0.46 * d);
    if (yy >= w.height) break;
    for (let dx = -spread; dx <= spread; dx++) {
      const xx = Math.floor(x + dx);
      if (xx < 0 || xx >= w.width || !enemyLineOfSight(s, x, y, xx, yy)) continue;
      const i = yy * w.width + xx, m = w.mat[i];
      if (m === M.FIRE) s.brush(xx, yy, 0, M.SMOKE);
      w.temp[i] = Math.max(-270, w.temp[i] - 60);
      if (m === M.WATER && w.temp[i] < -1 && (w.mat[i - w.width] === M.AIR || M.phase[w.mat[i - w.width]] === M.GAS)) {
        const chilled = w.temp[i];
        s.brush(xx, yy, 0, M.ICE);
        w.temp[i] = Math.max(-30, chilled);
      }
      s.thermal.active.rect(xx, yy, xx, yy);
      if (!(xx & 3) && !(yy & 3)) s.airflow.wake(xx, yy, dx / 28, 3.8);
    }
  }
}
export class TacticalEnemies {
  private shots: Clod[] = [];
  reset() { this.shots.length = 0; }
  attack(s: SimulationEngine, p: Player, e: Enemy & {kind: keyof typeof spell}, sees: boolean,
    warn?: (k: TacticalCue, x: number, y: number) => void, seal=false) {
    const x = e.x + e.width / 2, y = e.y + e.height / 2, px = p.x + p.width / 2, py = p.y + p.height / 2;
    const dx = px - x, dy = py - y, side = Math.sign(dx) || e.lastSide;
    const cfg = spell[e.kind], inRange = Math.hypot(dx, dy) <= cfg.range;
    if (!sees || !inRange || e.timer > 0 || e.stains.stunTicks > 0) e.charge = 0;
    else {
      if (++e.charge === 1) warn?.(cfg.cue, x, y);
      e.aimX = px; e.aimY = py;
      if (e.charge >= cfg.tell) {
        if (e.kind === 'FROST_MOTH') coldFan(s, x, e.y + e.height);
        else if (e.kind === 'ACID_CARRIER') acidSpray(s, x, y, side, false);
        else this.throwMud(s, p, e, side, seal);
        e.timer = e.kind === 'MASON_GOLEM' ? 125 : 90;
        e.charge = 0;
      }
    }
    if (e.kind === 'FROST_MOTH') {
      const windX = s.airflow.velocityX(x, y), windY = s.airflow.velocityY(x, y);
      if (Math.hypot(windX, windY) > 2) {
        e.gustTicks = 8;
        e.vx = Math.max(-7, Math.min(7, e.vx + windX * 0.65));
        e.vy = Math.max(-7, Math.min(7, e.vy + windY * 0.65));
      }
      if (e.gustTicks > 0) {
        e.gustTicks--;
        const n = Math.max(1, Math.ceil(Math.hypot(e.vx, e.vy)));
        for (let j = 1; j <= n; j++) {
          if (!blocked(s, e.x + e.vx * j / n, e.y + e.vy * j / n, e.width, e.height)) continue;
          e.stains.stunTicks = Math.max(70, e.stains.stunTicks);
          e.charge = e.gustTicks = 0;
          break;
        }
      } else {
        e.vx = sees && !e.charge ? Math.sign(dx) * Math.min(Math.abs(dx) / 14, 58 / 60) : e.vx * 0.8;
        e.vy = Math.sin(e.tick / 15) * 0.25 + (sees ? Math.max(-0.7, Math.min(0.7, (dy - 30) / 22)) : 0);
      }
    } else {
      const speed = e.kind === 'MASON_GOLEM' ? 32 / 60 : 54 / 60;
      e.vx = e.charge ? 0 : (sees ? side : e.lastSide * 0.45) * speed;
    }
  }
  private throwMud(s: SimulationEngine, p: Player, e: Enemy, dir: number, seal:boolean) {
    const x = e.x + e.width / 2, y = e.y + 2, foot = Math.floor(e.y + e.height);
    let gx = Math.max(5, Math.min(s.world.width - 6, p.x + (dir > 0 ? p.width + 10 : -10)));
    let gy = p.y + p.height - 6;
    // Prefer a real missing patch whose previous column was solid and whose next column is open.
    for (let n = 8; n < 110; n++) {
      const xx = Math.floor(x + dir * n);
      if (xx < 6 || xx >= s.world.width - 6 || foot >= s.world.height) break;
      if (hard(s, xx - dir, foot) && !hard(s, xx, foot) && !hard(s, xx + 4 * dir, foot)) {
        gx = xx + dir * 4; gy = foot + 4; break;
      }
    }
    const t = Math.max(8, Math.ceil(Math.abs(gx - x) / 3));
    this.shots.push({ x, y, vx: (gx - x) / t, vy: (gy - y) / t - 0.5 * 0.08 * (t + 1), ticks: t, seal });
  }
  advance(s: SimulationEngine, p: Player) {
    this.shots = this.shots.filter(b => {
      const ox = b.x, oy = b.y;
      b.vy += 0.08; b.x += b.vx; b.y += b.vy;
      const blocked = !enemyLineOfSight(s, ox, oy, b.x, b.y);
      if (!blocked && --b.ticks > 0) return true;
      const cx = Math.floor(blocked ? ox : b.x), cy = Math.floor(blocked ? oy : b.y);
      if(b.seal) {
        // Cast a mortared barricade onto the actual floor, never onto the player's body.
        let base=cy;
        while(base<s.world.height-1 && base<cy+20 && !hard(s,cx,base))base++;
        if(hard(s,cx,base)) for(let yy=base-1;yy>=Math.max(0,base-16);yy--) {
          for(let xx=cx-4;xx<cx+4;xx++) {
            if(xx>=p.x && xx<p.x+p.width && yy>=p.y && yy<p.y+p.height)continue;
            put(s,xx,yy,(yy-base+16)%5===0?M.MUD:M.STONE);
          }
        }
        return false;
      }
      for (let yy = cy - 5; yy < cy + 5; yy++) for (let xx = cx - 5; xx < cx + 5; xx++) {
        if (xx >= p.x && xx < p.x + p.width && yy >= p.y && yy < p.y + p.height) continue;
        put(s, xx, yy, M.MUD);
      }
      return false;
    });
  }
  burst(s: SimulationEngine, e: Enemy, enemies: readonly Enemy[], p: Player) {
    const sacWasHit=e.sacBurst;
    e.sacBurst = false;
    const x = Math.floor(e.x + e.width / 2), y = Math.floor(e.y + e.height * 0.4);
    acidSpray(s, x, y, 1, true);
    for (const v of [...enemies, p]) {
      if (v.dead || v === e) continue;
      const cx = v.x + v.width / 2, cy = v.y + v.height / 2, d = Math.hypot(cx - x, cy - y);
      if (d > 36 || !enemyLineOfSight(s, x, y, cx, cy)) continue;
      v.stains.corroded = Math.min(100, v.stains.corroded + 50 * (1 - d / 36));
      v.hurt(Math.max(1, Math.round(30 * (1 - d / 36))), '环境酸囊');
      if (sacWasHit && v !== p && v.dead) emitDiscovery(s.world,'D06',x,y);
    }
  }
  draw(c: CanvasRenderingContext2D) {
    for (const b of this.shots) {
      c.fillStyle = '#80553b'; c.fillRect(Math.floor(b.x) - 5, Math.floor(b.y) - 5, 10, 10);
      c.fillStyle = '#b68b60'; c.fillRect(Math.floor(b.x) - 3, Math.floor(b.y) - 3, 4, 2);
    }
  }
}
