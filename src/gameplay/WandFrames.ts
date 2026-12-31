import { BASE_RIG, isRig, readyRig, rigStats, rigWand, type Rig } from './ModularWeapons';
import { AMPS, startPair, type Amp, type START_KITS } from './WandChains';
import { MODIFIERS, PROJECTILES, ROLE_MODS, wand, defaults, type WandSlot } from './WandCatalog';
import { isElement } from './ElementSpellStats';
import { previewProgram, type ProgramCard } from './WandProgram';
import { volleyCost } from './WandVolley';

/** Slot-level mechanics. Ownership, station and timed reload checks live on the run, not on a HUD. */
export abstract class WandFrames {
  abstract reset(): void;
  protected readonly carry = new Map<object, number>();
  tuning = { overclock:false, cores:0, glass: false, penetrate: false, cooling: 1, siphon: false };
  ascensions: readonly string[] = [];
  slots = defaults();
  rogue = false;
  selected = 0;

  startRigKit(primary: Rig = BASE_RIG) {
    this.reset();
    this.rogue = true;
    this.slots = [rigWand(primary), rigWand({})];
    this.slots[0].oilReserve = 12; // Six starter droplets-pairs; charge regeneration never produces ammunition.
  }

  setRig(i: number, rig: Rig) {
    const w = this.slots[i];
    if (!Number.isInteger(i) || !w?.rig || !isRig(rig) || (w.aliquot && w.rig.PAYLOAD !== rig.PAYLOAD)) return false;
    // Swapping components cannot cool a hot frame, refund a shot, or bypass a burst lock.
    // Replace the object to break any pending pointer hold, including a hold on another drill.
    const next = rigWand(rig);
    next.mana = w.mana;
    next.cooldown = w.cooldown;
    next.remaining = w.remaining;
    next.heat = w.heat;
    next.charge = w.charge;
    next.aliquotMaterial = w.aliquotMaterial;
    next.overheated = w.overheated;
    next.aliquot = w.aliquot;
    next.oilReserve = w.oilReserve;
    this.carry.set(next, this.carry.get(w) ?? 0);
    this.carry.delete(w);
    this.slots[i] = next;
    const selected = this.slots[this.selected].rig;
    if (selected && !readyRig(selected)) {
      const ready = this.slots.findIndex(s => s.rig && readyRig(s.rig));
      if (ready >= 0) this.selected = ready;
    }
    return true;
  }

  /** Tactical swaps retain the physical slot identity, cadence, capacitor and thermal state. */
  hotSwapPayload(i: number, rig: Rig) {
    const w = this.slots[i], current = w?.rig;
    if (!Number.isInteger(i) || !current || w.aliquot || !isRig(rig) || !readyRig(rig) ||
        current.CHASSIS !== rig.CHASSIS || current.FIELD_MOD !== rig.FIELD_MOD || current.COUPLER !== rig.COUPLER ||
        current.PAYLOAD === rig.PAYLOAD) return false;
    const next = Object.freeze({ ...rig });
    const stats = rigStats(next);
    // Projectiles already in flight retain their own immutable rig record.
    w.rig = next;
    w.name = stats.name;
    return true;
  }

  /** Scripted diagnostic: launch via the same projectile, without replacing a paid-for rig. */
  withDemoFireball(index: number, cast: () => void) {
    if (!this.slots[index]) return false;
    const saved = this.slots[index], prior = this.selected;
    const demo = wand('泄洪演示火球', 'NONE', 'FIREBALL', 7, 22, 90, 33, 0, 5);
    this.slots[index] = demo;
    this.selected = index;
    try { cast(); }
    finally {
      this.slots[index] = saved;
      this.carry.delete(demo);
      this.selected = prior;
    }
    return true;
  }

  swapLoot(i: number, incoming: WandSlot) {
    this.carry.delete(this.slots[i]);
    this.slots[i] = incoming;
    this.select(i);
  }

  manaCost(i = this.selected) {
    const w = this.slots[i];
    return w && (!w.rig || readyRig(w.rig)) ? volleyCost(w, this.ascensions) : 0;
  }
  select(i: number) {
    const w = this.slots[i];
    if (Number.isInteger(i) && w && (!w.rig || readyRig(w.rig))) this.selected = i;
  }

  // Legacy and lab spells use the original grammar. They cannot overwrite an installed rig.
  startRunKit(id: keyof typeof START_KITS) {
    this.reset();
    this.rogue = true;
    this.slots = startPair(id);
  }
  startAbyssKit() {
    this.reset();
    this.rogue = true;
    this.slots = [
      wand('火矢 · 点油打怪', 'NONE', 'SPARK_BOLT', 7, 22, 90, 33, 0, 5),
      wand('光束 · 长按破岩', 'NONE', 'MINING_LASER', 9, 22, 110, 35, 0, 5),
    ];
  }
  setAmplifier(i: number, id: string) {
    if (!this.rogue || !Number.isInteger(i) || !this.slots[i] || this.slots[i].rig || !Object.hasOwn(AMPS, id))
      return false;
    this.slots[i].amplifier = id as Amp;
    return true;
  }
  installProgram(i: number, cards: readonly string[]) {
    const w = this.slots[i];
    if (!Number.isInteger(i) || !w || w.rig || !previewProgram(cards).ok) return false;
    w.program = Object.freeze(cards.slice() as ProgramCard[]);
    return true;
  }
  clearProgram(i: number) {
    if (!this.slots[i] || this.slots[i].rig) return false;
    delete this.slots[i].program;
    return true;
  }
  configure(i: number, m: string, p: string) {
    if (
      !Number.isInteger(i) || !this.slots[i] || this.slots[i].rig ||
      !(MODIFIERS.some((id) => id === m) || (this.rogue && (m === 'OIL_PRIMER' || ROLE_MODS.some(id=>id===m)))) ||
      !(PROJECTILES.some((id) => id === p) || isElement(p) || (this.rogue && p === 'WATER_FLASK'))
    ) return false;
    Object.assign(this.slots[i], { modifier: m, projectile: p });
    return true;
  }
}
