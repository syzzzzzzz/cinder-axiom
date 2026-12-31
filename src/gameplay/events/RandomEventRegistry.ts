import { expandedWeights, eventAffinity } from './ExpandedEvents';
import { hash } from '../RewardDealer';

export const EVENT_WEIGHT = {
  ...expandedWeights,
  thermal_altar: 6, electrolysis_fountain: 4, hydrostatic_scale: 5,
  trapped_miner: 7, unpowered_drone: 6, acid_trapped_smuggler: 4,
  bistable_box: 5, overload_smelter: 5, magnetic_roulette: 4,
  anoxic_obelisk: 3, glass_cannon_pact: 2, greed_oil_curse: 3,
} as const;
export type DrawId = keyof typeof EVENT_WEIGHT;
export type FieldId = 'gallery_key' | 'silt_press' | 'condensate_sampler' | 'crystal_resonator'
  | 'quench_sampler' | 'vent_kite' | 'cinder_sieve';
export type EventId = DrawId | FieldId;
type Point = {x:number;y:number};
export type FieldSite = {area:number; assay?:true; mounted?:true; returnLeg?:true; approach:Point; lock?:Point;
  stop?:'loop-out'|'loop-back'|'escape'|'approach'|'landmark'|'workshop'|'rest-stop';
  key?:'latched'|'loose'|'carried'|'spent'};

export interface EventSite {
  id: EventId; x: number; y: number; roll: number;
  state: 'active' | 'complete' | 'failed' | 'shop';
  progress: number; powered: number; sold: number;
  kicked?:boolean; last?:number;
  field?:FieldSite;
  damaged: boolean; displaced: boolean; quenched: boolean;
}
export function makeEvent(id: EventId, x: number, y: number, roll: number): EventSite {
  return { id, x, y, roll, state: 'active', progress: 0, powered: 0, sold: 0,
    damaged: false, displaced: false, quenched: false };
}

/** Independent stream: adding a shrine must not reshuffle rooms, gear or monster placement. */
export function eventDeck(seed: string, floor: number, glass = false, seen:EventId[]=[], biome='') {
  const key = seed + ':sanctuary:' + floor;
  const all = (Object.keys(EVENT_WEIGHT) as DrawId[]).filter(k => !glass || k !== 'glass_cannon_pact');
  let list=all.filter(id=>!seen.includes(id));
  if(!list.length) {seen.length=0;list=all;}
  const weight=(id:DrawId)=>EVENT_WEIGHT[id]*eventAffinity(biome,id);
  const result: DrawId[] = [];
  for (let i = 0; list.length && i <= (hash(key) & 1); i++) {
    let ticket = hash(key + ':' + i) % list.reduce((n, id) => n + weight(id), 0);
    const index = list.findIndex(id => (ticket -= weight(id)) < 0);
    result.push(list.splice(index, 1)[0]);
  }
  return result;
}
