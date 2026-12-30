import { rigStats } from "./ModularWeapons";
import { affixMana } from './WandAffixes';
import { castDelayTicks, spells, type WandSlot } from './WandCatalog';
import { previewProgram, type ProgramCard } from './WandProgram';
import { isBolt } from './AscensionPowers';

const costs = new WeakMap<readonly ProgramCard[], number>();
function basePrice(w: WandSlot) {
  if (w.rig) return rigStats(w.rig).energy;
  const mana = spells[w.projectile][0] * (w.modifier === 'TRIPLE_CAST' ? 3 : 1);
  const extra = w.modifier === 'TRIGGER_LIGHTNING' ? 4 : w.modifier === 'FLAME_TRAIL' ? 3 : 0;
  return (mana + extra) * (w.amplifier === 'FOCUS' ? 2 : 1) + affixMana(w.affix);
}

// Never brick a previously affordable trigger by asking for more than a full reservoir.
export const supportsRapid = (w: WandSlot, price = basePrice(w)) =>
  !w.program && isBolt(w.projectile) && price * 2 <= w.manaMax;

const rapid = (w: WandSlot, owned: readonly string[], price: number) =>
  owned.includes('rapid') && supportsRapid(w, price);

export function volleyCost(w: WandSlot, owned: readonly string[]) {
  if (w.program) {
    const cached = costs.get(w.program);
    if (cached !== undefined) return cached + affixMana(w.affix);
    const preview = previewProgram(w.program);
    if (!preview.ok) return Infinity;
    costs.set(w.program, preview.cost);
    return preview.cost + affixMana(w.affix);
  }
  const price = basePrice(w);
  return rapid(w, owned, price) ? price * 2 : price;
}

export function beginRecovery(w: WandSlot, carry: Map<object, number>, owned: readonly string[], rate=1) {
  const delay = rapid(w, owned, basePrice(w)) ? Math.min(castDelayTicks(w), 2) : castDelayTicks(w);
  const period = delay/rate + (carry.get(w) ?? 0);
  w.cooldown = Math.ceil(period - 1e-9);
  carry.set(w, period - w.cooldown);
  if (--w.remaining <= 0) {
    w.cooldown += w.amplifier === 'BLOOD' ? Math.ceil(w.rechargeTime / 2) : w.rechargeTime;
    w.remaining = w.burst;
  }
}

// Preserve the aimed trajectory; a second projectile flies a close parallel fan.
// A combined triple/double perk produces three pairs, not six divergent sightlines.
export function volleyAngle(i: number, n: number, paired: boolean) {
  if (!paired) return (i - (n - 1) / 2) * 11;
  return (Math.floor(i / 2) - (n / 2 - 1) / 2) * 11 - (i % 2) * 2.5;
}
