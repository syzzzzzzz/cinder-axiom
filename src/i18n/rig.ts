import { stockCircuit } from '../gameplay/StarterCircuits';
import type { Rig } from '../gameplay/ModularWeapons';
import { english } from './locale';
import { term } from './messages';

const short = {
  superrail:'Superconductor', thermite:'Thermite',
  jet: 'Jet', rail: 'Rail', mortar: 'Lob', pulse: 'Pulse', prism: 'Prism', drill: 'Drill',
  empty: '', oil: 'Oil', iron: 'Iron', brine: 'Brine', acid: 'Acid', mercury: 'Hg',
  igniter: 'Fire', electrode: 'Arc', flux: 'Flux', magnet: 'Pull', coolant: 'Cold', galvanic: 'Cell',
  direct: '', delay: '', twin: '', vent: '', reverse: '',
};

export function rigLabel(rig: Rig | undefined, fallback: string) {
  if (!english) return fallback;
  if (!rig?.CHASSIS || !rig.FIELD_MOD || !rig.PAYLOAD || !rig.COUPLER) return term(fallback);
  const effect = [short[rig.PAYLOAD], short[rig.FIELD_MOD]].filter(Boolean).join(' ');
  return (stockCircuit(rig) ? 'Starter ' : '') + short[rig.CHASSIS] + ' · ' + effect;
}
