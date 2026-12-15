import type { RoguelikeRun } from '../gameplay/RoguelikeRun';
import type { Wands } from '../gameplay/Wands';
import type { Amp } from '../gameplay/WandChains';
import { type Rig } from '../gameplay/ModularWeapons';
import { issueStartingKit } from '../gameplay/OpeningRecipe';
import { wand, type Modifier, type Projectile } from '../gameplay/WandCatalog';
import { recipeHash, type Element } from '../gameplay/AlchemyAnvil';

export const ARCHETYPE_IDS = ['DEMOLITIONIST','CRYO_ARCHITECT','BACKDRAFT_PYRO','PRISM_ARCANIST'] as const;
export type ArchetypeId = typeof ARCHETYPE_IDS[number];
export type ArchetypeChoice = ArchetypeId | 'RANDOM';
type Chain = readonly [Modifier,Projectile,Amp];
interface Definition { name:string; count:number; chains:readonly [Chain,Chain]; bottle:Element; hint:string }
export const ARCHETYPES: Record<ArchetypeId,Definition> = {
  DEMOLITIONIST: {name:'矿洞拆迁工',count:0,bottle:'OIL',hint:'长按钻束切穿岩层，铁屑会受到磁场牵引。',
    chains:[['NONE','MINING_LASER','STABLE_FOCUS'],['POWDER_PACK','SPARK_BOLT','OVERHEAT']]},
  CRYO_ARCHITECT: {name:'低温建筑师',count:6,bottle:'CRYO_GEL',hint:'振波推开追兵，盐水与冷凝胶能冻结地面。',
    chains:[['TRIPLE_CAST','CRYO_JET','BALANCED'],['SHARD_IMPACT','MUD_GLOB','BALANCED']]},
  BACKDRAFT_PYRO: {name:'回燃纵火犯',count:12,bottle:'STICKY_TAR',hint:'臼炮越过掩体铺油，火花阀延时引燃。',
    chains:[['ETHER_PRIMER','TAR_WEB','BALANCED'],['TIMED_SPARK','SPARK_BOLT','RECOIL']]},
  PRISM_ARCANIST: {name:'棱镜电弧师',count:18,bottle:'ETHER',hint:'棱镜分束，交变磁通加热金属，盐水可导电。',
    chains:[['NONE','PRISM_BEAM','FOCUS'],['TRIGGER_LIGHTNING','WATER_FLASK','HIGH_PRESSURE']]},
};
export const ARCHETYPE_RIGS = {
  DEMOLITIONIST: { CHASSIS: 'drill', PAYLOAD: 'iron', FIELD_MOD: 'magnet', COUPLER: 'direct' },
  CRYO_ARCHITECT: { CHASSIS: 'pulse', PAYLOAD: 'brine', FIELD_MOD: 'coolant', COUPLER: 'vent' },
  BACKDRAFT_PYRO: { CHASSIS: 'mortar', PAYLOAD: 'oil', FIELD_MOD: 'igniter', COUPLER: 'delay' },
  PRISM_ARCANIST: { CHASSIS: 'prism', PAYLOAD: 'brine', FIELD_MOD: 'flux', COUPLER: 'reverse' },
} as const satisfies Record<ArchetypeId, Rig>;
export const isArchetype = (s:string):s is ArchetypeId => ARCHETYPE_IDS.some(id=>s===id);
export function isArchetypeUnlocked(id:ArchetypeId,count:number,bossDefeated=false) {
  return isArchetype(id) && (count >= ARCHETYPES[id].count || (id === 'PRISM_ARCANIST' && bossDefeated));
}
export function createArchetypeLoadout(id:ArchetypeChoice,seed='') {
  const h=recipeHash(seed+'|starting-kit'), ids=ARCHETYPE_IDS;
  const a=id==='RANDOM' ? ids[h%4] : id, b=id==='RANDOM' ? ids[(h%4+1+((h>>>9)%3))%4] : id;
  const first=ARCHETYPES[a], second=ARCHETYPES[b];
  const wands=[first.chains[0],second.chains[1]].map(([m,p,amp],i) =>
    Object.assign(wand((i?second:first).name+' · '+(i?'触发':'布场'),m,p,12,32,110,32,2,4),{amplifier:amp}));
  return { id, wands, bottle: first.bottle, rig: ARCHETYPE_RIGS[a] };
}
export function equipArchetype(run:RoguelikeRun,wands:Wands,id:ArchetypeChoice,count:number,bossDefeated:boolean,
  forced=false) {
  if (run.state !== 'playing' || (id !== 'RANDOM' && (!isArchetype(id) ||
    (!forced && !isArchetypeUnlocked(id,count,bossDefeated))))) return false;
  const kit = createArchetypeLoadout(id, run.seed);
  return issueStartingKit(run, wands, kit.bottle, kit.wands, kit.rig);
}
