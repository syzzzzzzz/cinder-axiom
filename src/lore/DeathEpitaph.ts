import { DEATH_EPITAPHS } from './LoreData';

export type EpitaphId=keyof typeof DEATH_EPITAPHS;

const causes:Readonly<Record<string,EpitaphId>>={
  '结构坍塌':'STRUCTURAL_COLLAPSE','刚体砸击':'RIGID_CRUSH',
  '火焰':'FIRE_BURN','熔岩':'FIRE_BURN','喷气火星引燃了身上的原油':'FIRE_BURN',
  '消防回燃':'BACKDRAFT','环境回燃':'BACKDRAFT',
  '电击':'ELECTROCUTION','环境电弧':'ELECTROCUTION',
  '腐蚀':'HYPOXIA_ACID','酸雾缺氧':'HYPOXIA_ACID','密室缺氧':'HYPOXIA_ACID','毒气潜伏者':'HYPOXIA_ACID',
  '隔墙传热':'THERMAL_CONDUCTION','隔墙殉爆':'THERMAL_CONDUCTION',
  '脆化坠落':'BRITTLE_FALL','晶石折射光束':'REFRACTION_BEAM',
  '自伤爆炸':'SELF_BLAST','法术反噬爆炸':'SELF_BLAST',
  '炉心熔岩弹':'BOSS_CRUCIBLE','炉心火扇':'BOSS_CRUCIBLE','炉心断链砸地':'BOSS_CRUCIBLE',
};
export function deathEpitaphId(cause:string,chain:readonly string[]=[]):EpitaphId{
  if(Object.hasOwn(causes,cause))return causes[cause];
  // Do not mistake an earlier spark, explosion or structural warning for the lethal blow.
  if(cause && cause!=='生命耗尽')return 'DEFAULT';
  const last=chain.at(-1);
  return last && Object.hasOwn(causes,last) ? causes[last] : 'DEFAULT';
}
export const deathEpitaph=(cause:string,chain?:readonly string[])=>DEATH_EPITAPHS[deathEpitaphId(cause,chain)];
