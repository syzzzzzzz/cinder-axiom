import type { RoguelikeRun } from '../gameplay/RoguelikeRun';
import type { Wands } from '../gameplay/Wands';
import type { Amp } from '../gameplay/WandChains';
import { wand, type Modifier, type Projectile } from '../gameplay/WandCatalog';
import { recipeHash, type Element } from '../gameplay/AlchemyAnvil';

export const ARCHETYPE_IDS = ['DEMOLITIONIST','CRYO_ARCHITECT','BACKDRAFT_PYRO','PRISM_ARCANIST'] as const;
export type ArchetypeId = typeof ARCHETYPE_IDS[number];
export type ArchetypeChoice = ArchetypeId | 'RANDOM';
type Chain = readonly [Modifier,Projectile,Amp];
interface Definition { name:string; count:number; chains:readonly [Chain,Chain]; bottle:Element; hint:string }
export const ARCHETYPES: Record<ArchetypeId,Definition> = {
  DEMOLITIONIST: {name:'矿洞拆迁工',count:0,bottle:'OIL',hint:'稳住挖掘光束，再用火花引爆落点。',
    chains:[['NONE','MINING_LASER','STABLE_FOCUS'],['POWDER_PACK','SPARK_BOLT','OVERHEAT']]},
  CRYO_ARCHITECT: {name:'低温建筑师',count:6,bottle:'CRYO_GEL',hint:'用冷雾架桥，再用碎晶泥墙截断追兵。',
    chains:[['TRIPLE_CAST','CRYO_JET','BALANCED'],['SHARD_IMPACT','MUD_GLOB','BALANCED']]},
  BACKDRAFT_PYRO: {name:'回燃纵火犯',count:12,bottle:'STICKY_TAR',hint:'先将焦油与乙醚留在墙角，再退后点火。',
    chains:[['ETHER_PRIMER','TAR_WEB','BALANCED'],['TIMED_SPARK','SPARK_BOLT','RECOIL']]},
  PRISM_ARCANIST: {name:'棱镜电弧师',count:18,bottle:'ETHER',hint:'借晶柱折射光束，用带电水箭封锁另一条路。',
    chains:[['NONE','PRISM_BEAM','FOCUS'],['TRIGGER_LIGHTNING','WATER_FLASK','HIGH_PRESSURE']]},
};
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
  return {id,wands,bottle:first.bottle};
}
type Issue = { bottles:object; bottle:Element; mods:Modifier[]; shots:Projectile[]; amps:Amp[] };
const issued = new WeakMap<RoguelikeRun,Issue>();
export function returnStartingKit(run:RoguelikeRun) {
  const prev=issued.get(run), b=run.anvil.bottles;
  if (!prev || prev.bottles!==b) return true;
  if (b[prev.bottle]<1) return false;
  b[prev.bottle]--; run.modifiers=[...prev.mods]; run.projectiles=[...prev.shots]; run.amplifiers=[...prev.amps];
  issued.delete(run); return true;
}
export function equipArchetype(run:RoguelikeRun,wands:Wands,id:ArchetypeChoice,count:number,bossDefeated:boolean,
  forced=false) {
  if (run.state !== 'playing' || (id !== 'RANDOM' && (!isArchetype(id) ||
    (!forced && !isArchetypeUnlocked(id,count,bossDefeated))))) return false;
  const kit=createArchetypeLoadout(id,run.seed), bottles=run.anvil.bottles;
  if (!returnStartingKit(run)) return false;
  issued.set(run,{bottles,bottle:kit.bottle,mods:[...run.modifiers],
    shots:[...run.projectiles],amps:[...run.amplifiers]});
  wands.reset(); wands.rogue=true; wands.slots=kit.wands; bottles[kit.bottle]++;
  for (const slot of kit.wands) {
    run.learnSpell(slot.projectile);
    if (!run.modifiers.includes(slot.modifier)) run.modifiers.push(slot.modifier);
    if (!run.amplifiers.includes(slot.amplifier)) run.amplifiers.push(slot.amplifier);
  }
  return true;
}
