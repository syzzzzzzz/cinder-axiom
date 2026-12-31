import type { Story, StorySite } from './events/MultiActChains';
import { seedChains } from './events/MultiActChainRuntime';
import { blendLayer } from './AbyssLayers';
import { prepareHabitat } from './biomes/AbyssNativeBiomes';
import { seedEvents,seedRegional } from './events/EventRooms';
import { OptionalRoom } from './OptionalRoom';
import type { EventSite } from './events/RandomEventRegistry';
import { onExpedition } from './meta/Campaign';
import type { DungeonLab } from './DungeonLab';

export function expeditionState() {
  return {
    hybrid: undefined as import('./AbyssLayers').Hybrid | undefined,
    mountain: undefined as import('./HolyMarket').Market | undefined,
    chains:[] as Story[], storySites:[] as StorySite[], halfPrice:-1, cores:0,
    chassis:{} as Record<string,number>,
    seen: [] as EventSite['id'][], overclock:-1,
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
  w.tuning.cores=e.cores;
  w.tuning.overclock=w.selected===e.overclock;
  const effects = d.tower?.native ? r.mutatorIds : e.hybrid?.effects;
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

export function installExpedition(d:DungeonLab, a?:OptionalRoom,b?:OptionalRoom) {
  const t=d.tower, e=d.run.expedition;
  e.storySites=[];e.events=[];e.hybrid=undefined;e.until=0;
  if(!t) return;
  if(t.native || t.grammar || t.macro || t.cathedral && d.run.floor===4) {
    seedEvents(d,t,OptionalRoom.sideAnchors(a,b));
    seedChains(d);
    seedRegional(d,t,OptionalRoom.sideAnchors(a,b));
  }
  if(d.run.floor>=7 && t.grammar) {
    blendLayer(d,t);
    d.effects?.restoreOxygen();
  }
  prepareHabitat(d);
}
