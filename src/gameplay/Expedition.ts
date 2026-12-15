import type { EventSite } from './events/RandomEventRegistry';
import { onExpedition } from './meta/Campaign';
import type { DungeonLab } from './DungeonLab';

export function expeditionState() {
  return {
    hybrid: undefined as import('./AbyssLayers').Hybrid | undefined,
    mountain: undefined as import('./HolyMarket').Market | undefined,
    events: [] as EventSite[],
    rescues: 0, smelts: 0, glass: false, guardians: 0,
    discount: false, freeRefresh: false,
    cooling: 0, anoxic: 0, greed: 0, bonusDepth: 0,
    notice: '', serial: 0, until: 0,
  };
}

export function announce(d: DungeonLab, text: string) {
  const e = d.run.expedition;
  e.notice = text;
  e.serial++;
  e.until = d.run.activeTicks + 135;
  onExpedition(d);
}

export function attune(d: DungeonLab) {
  const { player: p, wands: w } = d.wizard, r = d.run, e = r.expedition;
  const starved = r.floor === e.anoxic;
  p.airRate = starved ? .5 : 1;
  w.tuning.penetrate = starved;
  w.tuning.glass = e.glass;
  const effects = e.hybrid?.effects;
  w.tuning.cooling = (1 + e.cooling * .25) * (effects?.includes('HYPEROXIA') ? .75 : 1);
  w.tuning.siphon = !!effects?.includes('THERMAL_SIPHON');
  w.programs.bonus = e.glass;
  w.programs.damage = starved ? 1.35 : 1;
  if (e.greed >= r.floor && !(r.activeTicks % 20)) {
    p.stains.oiled = Math.min(100, p.stains.oiled + 4);
  }
}

export function lootFactor(d: DungeonLab) {
  const r = d.run, e = r.expedition;
  return (r.floor <= e.greed ? 2 : 1) * (r.floor === e.bonusDepth ? 1.5 : 1);
}
