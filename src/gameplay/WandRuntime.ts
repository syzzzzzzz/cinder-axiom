import { RIG_CAPACITY, TANK_CAPACITY, cartridgeAccepts } from './RigEnergy';
import { isRig, readyRig, rigWand } from './ModularWeapons';
import { BELT_SIZE } from './WandBelt';
import type { SimulationEngine } from '../core/SimulationEngine';
import type { ReservedInfusion } from './AlchemyAnvil';
import type { ArchetypeSpells, RoleTicket } from './ArchetypeSpells';
import type { Shot, ShotPool } from './ShotPool';
import { spells, type WandSlot, type SpellTarget } from './WandCatalog';
import type { PrismRay } from './ElementSpells';
import type { WandGlowPool } from './WandGlowPool';
import { previewProgram, WandPrograms } from './WandProgram';

interface Lanes {
  moving:Shot[];slots:WandSlot[];carry:Map<object,number>;roles:ArchetypeSpells;programs:WandPrograms;
  fx:WandGlowPool;lastPrismRays:PrismRay[];selected:number;shots:number;casts:number;rogue:boolean;
  emission:number;seed:number;shotPool:ShotPool;
}
function check(ok:unknown):asserts ok {if(!ok)throw new RangeError('Invalid wand runtime');}
const uint=(n:number)=>Number.isSafeInteger(n)&&n>=0;
/** Store the identities of shared trigger tickets, not copies per pellet, including spray-level hit lists. */
export function saveRuntime(v:Lanes,targets:readonly SpellTarget[]){
  const ids=(set:Set<SpellTarget>)=>[...set].map(t=>targets.indexOf(t)).filter(i=>i>=0);
  const infusions:ReservedInfusion[]=[],roles:RoleTicket[]=[],sprays:Set<SpellTarget>[]=[];
  function ref<T>(array:T[],value?:T){
    if(value===undefined)return -1;
    const i=array.indexOf(value);
    return i<0?array.push(value)-1:i;
  }
  const moving=v.moving.map(({pierced,sprayHits,infusion,role,...shot})=>({
    ...shot,pierced:ids(pierced),spray:ref(sprays,sprayHits),infusion:ref(infusions,infusion),role:ref(roles,role),
  }));
  const lights:number[]=[];
  v.fx.emit((x,y,r,g,b,life)=>lights.push(x,y,r,g,b,life));
  return structuredClone({version:1,moving,infusions,roles,sprays:sprays.map(ids),lights,
    slots:v.slots,selected:v.selected,shots:v.shots,casts:v.casts,rogue:v.rogue,emission:v.emission,
    seed:v.seed,carry:v.slots.map(s=>v.carry.get(s)??0),rays:v.lastPrismRays,fuses:v.roles.exportFuses(),
    programs:v.programs.exportState(),lastField:v.programs.lastField,
  });
}
export type WandRuntime=ReturnType<typeof saveRuntime>;

export function loadRuntime(v:Lanes,snapshot:WandRuntime,targets:readonly SpellTarget[],sim?:SimulationEngine){
  const data=structuredClone(snapshot);
  check(data.version===1&&data.moving.length<=4096&&data.lights.length<=4096*6&&data.lights.length%6===0);
  check(data.slots.length>0&&data.slots.length<=(data.rogue ? BELT_SIZE : 3)&&data.carry.length===data.slots.length);
  check([data.shots,data.casts,data.emission,data.selected,data.seed].every(uint)&&data.selected<data.slots.length);
  check(data.seed<=0xffffffff&&typeof data.rogue==='boolean'&&data.lights.every(Number.isFinite));
  for(const w of data.slots){
    check(Object.hasOwn(spells,w.projectile)&&w.mana>=0&&w.mana<=w.manaMax&&uint(w.cooldown));
    if (w.rig !== undefined) {
      check(isRig(w.rig) && !w.program && !w.affix && !w.infusion && w.projectile === rigWand(w.rig).projectile);
      check(w.modifier === 'NONE' && w.amplifier === 'BALANCED');
      check(typeof w.heat === 'number' && w.heat >= 0 && w.heat <= 100 && typeof w.overheated === 'boolean');
      check(w.aliquot !== undefined && uint(w.aliquot) && w.aliquot <= TANK_CAPACITY);
      check(w.oilReserve === undefined || uint(w.oilReserve) && w.oilReserve <= TANK_CAPACITY);
      check(w.rig.PAYLOAD !== 'oil' || w.aliquot + (w.oilReserve ?? 0) <= TANK_CAPACITY);
      check(w.charge === undefined || typeof w.charge === 'number' && w.charge >= 0 && w.charge <= RIG_CAPACITY);
      check(w.aliquotMaterial === undefined || w.aliquot > 0 && cartridgeAccepts(w.rig.PAYLOAD, w.aliquotMaterial));
      Object.freeze(w.rig);
    }
    if(w.program){check(previewProgram(w.program).ok);Object.freeze(w.program);}
  }
  check(data.carry.every(n=>Number.isFinite(n)&&Math.abs(n)<=1));
  const bind=(i:number)=>{check(uint(i)&&i<targets.length);return targets[i];};
  const ref=<T>(array:T[],i:number)=>{
    if(i===-1)return undefined;
    check(uint(i)&&i<array.length);return array[i];
  };
  const sprays=data.sprays.map(list=>new Set(list.map(bind)));
  const restored=data.moving.map(({pierced,spray,infusion,role,...shot})=>{
    check(Object.hasOwn(spells,shot.p)&&[shot.x,shot.y,shot.vx,shot.vy,shot.dist].every(Number.isFinite));
    if (shot.rig !== undefined) {
      check(isRig(shot.rig) && readyRig(shot.rig) && shot.p === rigWand(shot.rig).projectile);
      check(shot.aliquot === undefined || uint(shot.aliquot) && shot.aliquot <= TANK_CAPACITY);
      check(shot.aliquotMaterial === undefined ||
        (shot.aliquot ?? 0) > 0 && cartridgeAccepts(shot.rig.PAYLOAD, shot.aliquotMaterial));
      check(shot.rigPower === undefined || typeof shot.rigPower === 'number' &&
        shot.rigPower >= 1 && shot.rigPower <= 1.685);
      check(shot.venting === undefined || typeof shot.venting === 'boolean');
      Object.freeze(shot.rig);
    }
    return {...shot,pierced:new Set(pierced.map(bind)),sprayHits:ref(sprays,spray),
      infusion:ref(data.infusions,infusion),role:ref(data.roles,role)};
  });
  const programs=new WandPrograms();
  programs.importState(data.programs);
  check(data.fuses.length <= 512 && data.fuses.every(f => sim && uint(f.left) && f.left <= 30 &&
    [f.x, f.y].every(Number.isFinite) && (f.rig === undefined || typeof f.rig === 'boolean')));
  v.programs.importState(data.programs);
  v.programs.lastField=data.lastField;
  v.roles.importFuses(data.fuses,sim);
  v.shotPool.clear(v.moving);
  for(const shot of restored){
    const pooled=v.shotPool.take();
    check(pooled);
    Object.assign(pooled,shot,{affix:shot.affix,rangeScale:shot.rangeScale});
    v.moving.push(pooled);
  }
  v.carry.clear();
  data.slots.forEach((w,i)=>v.carry.set(w,data.carry[i]));
  v.fx.count=0;
  const l=data.lights;
  for(let i=0;i<l.length;i+=6)v.fx.add(l[i],l[i+1],l[i+2],l[i+3],l[i+4],l[i+5]);
  return data;
}
