import type { Element } from './AlchemyAnvil';
import { STOCK } from './StarterCircuits';
import { type Rig } from './ModularWeapons';
import { wand, type Modifier, type Projectile } from './WandCatalog';
import type { Amp } from './WandChains';

type Chain = readonly [name: string, mod: Modifier, shot: Projectile, amp: Amp];
type Opening = { rig: Required<Rig>; bottle: Element; chains: readonly [Chain, Chain] };

// Six base frames; the campaign gates them via codex milestones. Specialists in progression/Archetypes keep their own unlocks.
// Large runs mount exactly one rig and learn both recipes; small runs wield the pair directly.
export const START_KITS = {
  oil: {
    rig: STOCK.oil, bottle: 'OIL',
    chains: [['倾油壶', 'NONE', 'OIL_FLASK', 'BALANCED'], ['余烬杖', 'OIL_PRIMER', 'FIREBALL', 'OVERHEAT']],
  },
  storm: {
    rig: STOCK.storm,
    bottle: 'CRYO_GEL',
    chains: [['引潮壶', 'NONE', 'WATER_FLASK', 'BALANCED'], ['震潮杖', 'WET_CRIT', 'CHAIN_LIGHTNING', 'RECOIL']],
  },
  frost: {
    rig: STOCK.frost,
    bottle: 'CRYO_GEL',
    chains: [['霜晶束', 'NONE', 'CRYO_JET', 'BALANCED'], ['折光镜', 'SHARD_IMPACT', 'PRISM_BEAM', 'FOCUS']],
  },
  cinder: {
    rig: STOCK.cinder,
    bottle: 'STICKY_TAR',
    chains: [['焦油网', 'NONE', 'TAR_WEB', 'BALANCED'], ['双焰', 'TIMED_SPARK', 'FIREBALL', 'RECOIL']],
  },
  lodestone: {
    rig: STOCK.lodestone,
    bottle: 'ETHER',
    chains: [['土垒', 'NONE', 'MUD_GLOB', 'BALANCED'], ['震散', 'TRIPLE_CAST', 'SPARK_BOLT', 'RECOIL']],
  },
  auger: {
    rig: STOCK.auger,
    bottle: 'THERMITE',
    chains: [['钻岩束', 'NONE', 'MINING_LASER', 'STABLE_FOCUS'], ['铸流', 'NONE', 'THERMITE_LANCE', 'BALANCED']],
  },
} as const satisfies Record<string, Opening>;

export type BasicKitId = keyof typeof START_KITS;
export const isStarterKit = (id: unknown): id is BasicKitId => typeof id === 'string' && Object.hasOwn(START_KITS, id);

export function startPair(id: BasicKitId) {
  const { chains }: Opening = START_KITS[id];
  return chains.map(([name, mod, shot, amplifier], i) => ({
    ...(i ? wand(name, mod, shot, 15, 36, 110, 35, 0, 3) : wand(name, mod, shot, 11, 25, 100, 32, 0, 4)),
    amplifier,
  }));
}
