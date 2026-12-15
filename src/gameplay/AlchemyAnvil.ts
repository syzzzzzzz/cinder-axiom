import * as M from '../core/materials';
import type { SimulationEngine } from '../core/SimulationEngine';
import type { RoguelikeRun } from './RoguelikeRun';
import type { Wands } from './Wands';
import { MODIFIER_NAMES, PROJECTILE_NAMES, type Modifier, type Projectile, type WandSlot } from './WandCatalog';
import { AMPS, type Amp } from './WandChains';

export const BOTTLES = ['CRYO_GEL', 'THERMITE', 'ETHER', 'STICKY_TAR', 'OIL'] as const;
export type Element = (typeof BOTTLES)[number];
export const ELEMENT_NAMES = { CRYO_GEL: '液氮', THERMITE: '铝热', ETHER: '乙醚', STICKY_TAR: '焦油', OIL: '原油' };
export type Socket = 0 | 1 | 2;
const keys = ['modifier', 'projectile', 'amplifier'] as const;
const inventory = (): Record<Element, number> => ({ CRYO_GEL: 0, THERMITE: 0, ETHER: 0, STICKY_TAR: 0, OIL: 0 });
export function recipeHash(seed: string) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

export class AlchemyAnvil {
  bottles = inventory();
  used = 0;
  preview: { slot: Socket; id: string; title: string; cost: number; wandIndex: number } | null = null;
  private original?: WandSlot;
  private before = '';
  cost(depth: number) { return 35 + 15 * depth; }
  reset() { this.bottles = inventory(); this.visit(); }
  visit() { this.used = 0; this.cancel(); }
  cancel() { this.preview = null; this.original = undefined; }
  quote(r: RoguelikeRun, w: Wands, slot: Socket) {
    this.cancel();
    const item = w.slots[w.selected];
    if (r.state !== 'rest' || this.used >= 2 || !item || item.rig || !keys[slot]) return null;
    const ids: readonly string[] = slot === 0 ? Object.keys(MODIFIER_NAMES) :
      slot === 1 ? Object.keys(PROJECTILE_NAMES) : Object.keys(AMPS);
    const names: Record<string, string> = slot === 0 ? MODIFIER_NAMES : slot === 1 ? PROJECTILE_NAMES : AMPS;
    this.before = item[keys[slot]];
    const pool = ids.filter((id) => id !== this.before);
    const salt = [r.seed, r.floor, this.used, w.selected, slot, this.before].join('|');
    const id = pool[recipeHash(salt) % pool.length];
    this.original = item;
    // Cancelling and reopening reveals the same recipe; no free rerolls or payment on preview.
    return this.preview = { slot, id, title: names[id], cost: this.cost(r.floor), wandIndex: w.selected };
  }
  commit(r: RoguelikeRun, w: Wands) {
    const q = this.preview, item = w.slots[w.selected];
    if (!q || !item || item.rig || r.state !== 'rest' || this.used >= 2 || r.gold < q.cost ||
      q.cost !== this.cost(r.floor) || w.selected !== q.wandIndex || item !== this.original ||
      item[keys[q.slot]] !== this.before) return false;
    if (q.slot === 0) {
      const id = q.id as Modifier;
      if (!Object.prototype.hasOwnProperty.call(MODIFIER_NAMES, id)) return false;
      item.modifier = id;
      if (!r.modifiers.includes(id)) r.modifiers.push(id);
    } else if (q.slot === 1) {
      const id = q.id as Projectile;
      if (!Object.prototype.hasOwnProperty.call(PROJECTILE_NAMES, id)) return false;
      item.projectile = id; r.learnSpell(id);
    } else {
      const id = q.id as Amp;
      if (!Object.prototype.hasOwnProperty.call(AMPS, id)) return false;
      item.amplifier = id;
      if (!r.amplifiers.includes(id)) r.amplifiers.push(id);
    }
    item.origin = 'REFORGED_WAND';
    r.gold -= q.cost; this.used++; this.cancel();
    return true;
  }
  infuse(r: RoguelikeRun, w: Wands, element: Element) {
    const item = w.slots[w.selected];
    if (!item || item.rig || r.state !== 'rest' || !BOTTLES.includes(element) ||
        this.bottles[element] < 1) return false;
    this.bottles[element]--;
    item.infusion = { element, remaining: 5 };
    return true;
  }
}

export interface ReservedInfusion { element: Element; spent: boolean }
/** One shared ticket per paid trigger: pellets, triple-cast and prism children cannot multiply a bottle. */
export function reserveInfusion(w: WandSlot): ReservedInfusion | undefined {
  const i = w.infusion;
  if (!i || i.remaining <= 0) return;
  if (--i.remaining === 0) delete w.infusion;
  return { element: i.element, spent: false };
}

/** Splash backwards from the last traversable point at real contact/range expiry (not the muzzle). */
export function releaseInfusion(ticket: ReservedInfusion | undefined, sim: SimulationEngine,
  x: number, y: number, dx: number, dy: number) {
  if (!ticket || ticket.spent) return;
  ticket.spent = true;
  const world = sim.world, theta = Math.atan2(-dy, -dx), m = M[ticket.element];
  for (let k = -2; k <= 2; k++) {
    const angle = theta + k * 0.32;
    for (let d = 0; d <= 5; d += 0.5) {
      const a = Math.floor(x + 0.5 + d * Math.cos(angle)), b = Math.floor(y + 0.5 + d * Math.sin(angle));
      if (a < 0 || b < 0 || a >= world.width || b >= world.height) break;
      const prior = world.mat[b * world.width + a];
      if (prior !== M.AIR && prior !== m && M.phase[prior] === M.SOLID) break;
      if (prior === M.AIR) sim.brush(a, b, 0, m);
    }
  }
}
