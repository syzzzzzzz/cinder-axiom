import type { DungeonLab } from './DungeonLab';
import { canBuild } from './DungeonRigging';
import { wand, type WandSlot } from './WandCatalog';
import type { WandAffix } from './WandAffixes';
import type { ProgramCard } from './WandProgram';

type Blueprint = {
  name: string;
  hint: string;
  affix: WandAffix;
  program: readonly ['ON_HIT', 'SPARK_BOLT' | 'FIREBALL', ...ProgramCard[]];
};

// The apprentice is still earned at the first camp. A missed floor never blocks the next one.
const route: Partial<Record<number, Blueprint>> = {
  2: {
    name: '油纹引火杖', hint: '命中洒油，铺开三簇火种', affix: 'OIL_SIGIL',
    program: ['ON_HIT', 'SPARK_BOLT', 'MULTI', 'EMBER_SEED'],
  },
  3: {
    name: '磁葬感应杖', hint: '盐水通电，击杀再放磁脉冲', affix: 'FLUX_WAKE',
    program: ['ON_HIT', 'SPARK_BOLT', 'BRINE_ORB', 'ELECTRODE_PAIR', 'FLUX_PULSE'],
  },
  4: {
    name: '炽印熔心杖', hint: '火球引磁，追击燃烧目标', affix: 'CINDER_OATH',
    program: ['ON_HIT', 'FIREBALL', 'MULTI', 'EMBER_SEED', 'FLUX_PULSE'],
  },
};

export function routeWand(depth: number) {
  const plan = route[depth];
  if (!plan) return;
  const slot = wand(plan.name, 'NONE', plan.program[1], 10, 22, 175, 45, 0, 4);
  slot.affix = plan.affix;
  slot.rarity = depth === 2 ? 'uncommon' : 'rare';
  slot.program = Object.freeze(plan.program.slice());
  return slot;
}

const originals = Object.values(route);
export function originalPlan(slot: WandSlot) {
  return originals.find(plan => plan?.name === slot.name && plan.affix === slot.affix);
}

/** The source must still be on this belt at the moment of the click. Copy no affix or charge. */
export function borrowOriginal(d: DungeonLab, source: WandSlot, target: WandSlot) {
  const w = d.wizard.wands, plan = originalPlan(source);
  if (!plan || !canBuild(d) || !w.slots.includes(source)) return false;
  return w.installProgram(w.slots.indexOf(target), plan.program);
}
