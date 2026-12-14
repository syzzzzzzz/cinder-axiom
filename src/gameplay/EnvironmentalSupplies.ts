import { refreshWeapon } from './RigEnergy';
import type { WandSlot } from './WandCatalog';
import type { SimulationEngine } from '../core/SimulationEngine';
import { enemyLineOfSight, hard } from './EnemyTerrain';

type Receiver = {
  x: number; y: number; width: number; height: number; hp: number;
  maxHp?: number; heal?: (n: number) => number; dead?: boolean;
};
type Mana = Pick<WandSlot, 'rig' | 'charge' | 'mana' | 'manaMax'>;
type Orb = { x: number; y: number; count: number };
const CAPACITY = 64;

/** One physical pickup per environmental kill. Wallet and kill accounting stay in Enemies. */
export class EnvironmentalSupplies {
  readonly orbs: Orb[] = [];
  clear() { this.orbs.length = 0; }
  drop(x: number, y: number) {
    if (this.orbs.length < CAPACITY) this.orbs.push({ x, y, count: 1 });
    else {
      let closest = this.orbs[0], range = Infinity;
      for (const orb of this.orbs) {
        const r = (orb.x - x) ** 2 + (orb.y - y) ** 2;
        if (r < range) { closest = orb; range = r; }
      }
      closest.count++;
    }
  }
  step(sim: SimulationEngine, p: Receiver, wand: Mana): number {
    if (p.dead) return 0;
    const x = p.x + p.width / 2, y = p.y + p.height / 2;
    let collected = 0;
    for (let i = this.orbs.length - 1; i >= 0; i--) {
      const o = this.orbs[i], dx = x - o.x, dy = y - o.y, r = Math.hypot(dx, dy);
      if (r > 28 || !enemyLineOfSight(sim, o.x, o.y, x, y)) continue;
      if (r <= 2.5) {
        collected += o.count;
        this.orbs[i] = this.orbs[this.orbs.length - 1];
        this.orbs.pop();
      } else {
        const nx = o.x + dx * 0.8 / r, ny = o.y + dy * 0.8 / r;
        if (!hard(sim, nx, ny)) { o.x = nx; o.y = ny; }
      }
    }
    if (collected) {
      if (p.heal) p.heal(collected * 5);
      else p.hp = Math.min(p.maxHp ?? 100, p.hp + collected * 5);
      refreshWeapon(wand, collected * 18);
    }
    return collected;
  }
  draw(c: CanvasRenderingContext2D) {
    for (const o of this.orbs) {
      const x = o.x | 0, y = o.y | 0;
      c.fillStyle = '#245e52';
      c.fillRect(x - 2, y - 2, 5, 5);
      c.fillStyle = '#9ffed9';
      c.fillRect(x - 1, y, 3, 1);
      c.fillRect(x, y - 1, 1, 3);
    }
  }
}
