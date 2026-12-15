import { FOUNDATION } from '../core/TerrainHardness';
import type { SimulationEngine } from '../core/SimulationEngine';
import type { Player } from './Player';
import { AIR, WATER, WOOD, STONE, ROCK, CRYSTAL, STEAM, FIRE } from '../core/materials';
import { hard, put } from './EnemyTerrain';
export type Bolt = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  source?: string;
  fire: boolean;
  life: number;
};
export function advanceBolts(s: SimulationEngine, p: Player, bolts: Bolt[], tick: number, pool?: BoltPool) {
  let live = 0;
  for (let i = 0; i < bolts.length; i++) {
    const bolt = bolts[i];
    if (advance(s, p, bolt, tick)) bolts[live++] = bolt;
    else pool?.release(bolt);
  }
  bolts.length = live;
  return bolts;
}
function advance(s: SimulationEngine, p: Player, b: Bolt, tick: number) {
      b.life--;
      if (!b.fire) b.vy += 0.012;
      if (b.fire && s.airflow.couplingEnabled) {
        b.vx = Math.max(-4, Math.min(4, b.vx + 0.10 * s.airflow.velocityX(b.x, b.y)));
        b.vy = Math.max(-4, Math.min(4, b.vy + 0.10 * s.airflow.velocityY(b.x, b.y)));
        s.airflow.wake(b.x, b.y, b.vx * 0.025, b.vy * 0.025);
      }
      const n = Math.ceil(Math.hypot(b.vx, b.vy));
      for (let i = 0; i < n; i++) {
        const xx = b.x + b.vx / n,
          yy = b.y + b.vy / n;
        if (xx < 0 || xx >= s.world.width || yy < 0 || yy >= s.world.height || b.life <= 0) return false;
        if (hard(s, Math.floor(xx), Math.floor(yy))) {
          if (!b.fire) {
            const cx = Math.floor(xx),
              cy = Math.floor(yy);
            if (s.world.mat[cy * s.world.width + cx] === CRYSTAL) s.explosions.shatter(cx, cy, 8);
            for (let j = -2; j <= 2; j++)
              for (let k = -2; k <= 2; k++) {
                if (k * k + j * j > 4) continue;
                const x = cx + k,
                  y = cy + j;
                if (x < 0 || x >= s.world.width || y < 0 || y >= s.world.height) continue;
                const i = y * s.world.width + x;
                if (s.world.flags[i] & FOUNDATION) continue;
                const m = s.world.mat[i];
                if (m === WOOD || m === STONE || m === ROCK) {
                  s.brush(x, y, 0, AIR);
                  if (m === WOOD) s.recordMaterialAudio('woodBreak',x,y);
                }
              }
          } else put(s, b.x, b.y, FIRE);
          return false;
        }
        if (b.fire && i === 0 && tick % 4 === 0) put(s, b.x, b.y, FIRE);
        b.x = xx;
        b.y = yy;
        if (b.fire && s.world.mat[Math.floor(yy) * s.world.width + Math.floor(xx)] === WATER) {
          s.brush(Math.floor(xx), Math.floor(yy), 0, STEAM);
          return false;
        }
        if (!p.dead && xx >= p.x && xx < p.x + p.width && yy >= p.y && yy < p.y + p.height) {
          p.hurt(b.fire ? 8 : 12, b.source ?? (b.fire ? '游火灵' : '石炮塔'));
          if (b.fire) put(s, xx, yy, FIRE);
          return false;
        }
      }
      return true;
}

export class BoltPool {
  readonly active: Bolt[] = [];
  private readonly free: Bolt[] = [];
  constructor() {
    // 256 enemies, shot life 115 ticks. Even enraged turrets cannot fire every tick.
    for (let i = 0; i < 2048; i++) this.free.push({ x: 0, y: 0, vx: 0, vy: 0, fire: false, life: 0 });
  }
  fire(x: number, y: number, vx: number, vy: number, flame: boolean, source?: string) {
    const b = this.free.pop();
    if (!b) return;
    b.source = source;
    b.x = x; b.y = y; b.vx = vx; b.vy = vy; b.fire = flame; b.life = 115;
    this.active.push(b);
  }
  release(b: Bolt) { this.free.push(b); }
  clear() {
    while (this.active.length) this.release(this.active.pop()!);
  }
}
