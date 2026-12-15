import { hash } from '../RewardDealer';

export const EVENT_WEIGHT = {
  thermal_altar: 6, electrolysis_fountain: 4, hydrostatic_scale: 5,
  trapped_miner: 7, unpowered_drone: 6, acid_trapped_smuggler: 4,
  bistable_box: 5, overload_smelter: 5, magnetic_roulette: 4,
  anoxic_obelisk: 3, glass_cannon_pact: 2, greed_oil_curse: 3,
} as const;
export type EventId = keyof typeof EVENT_WEIGHT;
export interface EventSite {
  id: EventId; x: number; y: number; roll: number;
  state: 'active' | 'complete' | 'failed' | 'shop';
  progress: number; powered: number; sold: number;
  damaged: boolean; displaced: boolean; quenched: boolean;
}
export function makeEvent(id: EventId, x: number, y: number, roll: number): EventSite {
  return { id, x, y, roll, state: 'active', progress: 0, powered: 0, sold: 0,
    damaged: false, displaced: false, quenched: false };
}

/** Independent stream: adding a shrine must not reshuffle rooms, gear or monster placement. */
export function eventDeck(seed: string, floor: number, glass = false) {
  const key = seed + ':sanctuary:' + floor;
  const list = (Object.keys(EVENT_WEIGHT) as EventId[]).filter(k => !glass || k !== 'glass_cannon_pact');
  const result: EventId[] = [];
  for (let i = 0; i <= (hash(key) & 1); i++) {
    let ticket = hash(key + ':' + i) % list.reduce((n, id) => n + EVENT_WEIGHT[id], 0);
    const index = list.findIndex(id => (ticket -= EVENT_WEIGHT[id]) < 0);
    result.push(list.splice(index, 1)[0]);
  }
  return result;
}
