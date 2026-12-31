import { AIR, ACID, ACID_GAS, BURNING, ETHER, FIRE, GUNPOWDER, LAVA, LIQUID, METAL,
  OIL, SOLID, POWDER, SPARK, WATER, WOOD, phase } from '../core/materials';
import type { GridWorld } from '../core/GridWorld';
import type { EnemyKind, EnemySpawn } from './WorldGen';
import { enemyStats } from './EnemyBody';
import type { BiomeId } from './Biomes';

export type BattlePoint={x:number;y:number};
export type BattlePad={p:BattlePoint;witness:BattlePoint;habitat:'floor'|'air'|'ceiling'|'water';timber:boolean};
export const battleDistance=(a:BattlePoint,b:BattlePoint)=>Math.hypot(a.x-b.x,a.y-b.y);
const hazardous=(m:number)=>m===ACID||m===ACID_GAS||m===ETHER||m===FIRE||m===GUNPOWDER||
  m===LAVA||m===OIL||m===SPARK;
const isSolid=(m:number)=>m!==AIR&&m!==SPARK&&phase[m]===SOLID;
export const enemyFoot=(e:EnemySpawn)=>({x:e.x+(enemyStats[e.kind][0]+(e.elite?2:0))/2,
  y:e.y+enemyStats[e.kind][1]+(e.elite?2:0)});
export function clearBattleRay(w:GridWorld,a:BattlePoint,b:BattlePoint){
  const n=Math.max(1,Math.ceil(battleDistance(a,b)));
  for(let i=0;i<=n;i++){
    const x=Math.floor(a.x+(b.x-a.x)*i/n),y=Math.floor(a.y-6+(b.y-a.y)*i/n);
    const m=w.mat[y*w.width+x];if(m!==AIR&&(phase[m]===SOLID||phase[m]===POWDER))return false;
  }
  return true;
}
function clear(w:GridWorld,p:BattlePoint,half:number,height:number){
  if(p.x-half<33||p.x+half>=w.width-33||p.y-height<33||p.y+5>=w.height-33)return false;
  for(let y=p.y-height;y<p.y;y++)for(let x=p.x-half;x<=p.x+half;x++){
    if(w.mat[y*w.width+x]!==AIR)return false;
  }
  return true;
}
function footing(w:GridWorld,p:BattlePoint,half:number){
  if(!clear(w,p,half,14))return undefined;
  let timber=false;
  for(let y=p.y;y<p.y+4;y++)for(let x=p.x-half;x<=p.x+half;x++){
    const m=w.mat[y*w.width+x];if(!isSolid(m))return undefined;
    if(m===WOOD)timber=true;
  }
  return {timber};
}
function ambientSafe(w:GridWorld,p:BattlePoint,wet=false){
  for(let y=p.y-19;y<=p.y+5;y++)for(let x=p.x-13;x<=p.x+13;x++){
    const i=y*w.width+x,m=w.mat[i];
    if(hazardous(m)||w.flags[i]&BURNING||w.temp[i]>130||phase[m]===LIQUID&&!(wet&&m===WATER))return false;
  }
  return true;
}
export function canOccupy(w:GridWorld,p:BattlePoint,kind:EnemyKind){
  const [width,height]=enemyStats[kind],x=p.x-(width>>1),y=p.y-height;
  if(x<33||x+width>=w.width-33||y<33||p.y>=w.height-33)return false;
  for(let b=y;b<p.y;b++)for(let a=x;a<x+width;a++){
    if(w.mat[b*w.width+a]!==AIR)return false;
  }
  return true;
}
export const flyingSpecies:Partial<Record<BiomeId,readonly EnemyKind[]>>={
  FLOODED:['ARC_DRONE'],FOUNDRY:['mag_lev_hammerguard','FIRE_WISP'],FROZEN_VAULT:['FROST_MOTH'],
  CRYSTAL_HALL:['refracting_prism_wraith','CRYSTAL_SPIRIT'],
};
const timberSpecies:Record<BiomeId,readonly EnemyKind[]>={
  MINES:['rock_shell_carrier','OIL_SLIME'],FLOODED:['ARC_DRONE','MIST_DAMPENER'],CORROSIVE:['GAS_STALKER'],
  FOUNDRY:['mag_lev_hammerguard','MASON_GOLEM'],FROZEN_VAULT:['FROST_MOTH','ICE_CHARGER'],
  CRYSTAL_HALL:['refracting_prism_wraith','CRYSTAL_SPIRIT'],
};
export function padRoster(biome:BiomeId,roster:readonly EnemyKind[],pad:BattlePad){
  if(pad.habitat==='ceiling')return ['acid_drip_leech'] as const;
  if(pad.habitat==='water')return ['arcing_hydra','ballast_lurker'] as const;
  if(pad.habitat==='air')return (flyingSpecies[biome]??[]).filter(k=>!pad.timber||timberSpecies[biome].includes(k));
  if(pad.timber)return timberSpecies[biome];
  // The foundry's established opening already includes oil slimes. On cool, non-timber
  // foundry platforms these make a low-health complement to the heavy furnace constructs.
  const local=biome==='FOUNDRY'?[...roster,'OIL_SLIME' as const]:roster;
  return local.filter(k=>k!=='acid_drip_leech'&&k!=='arcing_hydra'&&!(flyingSpecies[biome]??[]).includes(k));
}
/** Local slots are proven around real reachable player poses, after all furnishing. A floor slot
 * has at least 21px of solid footing/headroom and continuous access from its witness; timber
 * demands a 57px thick walkway. Fly/ceiling/water slots require a real nearby firing ledge. */
export function battlePads(w:GridWorld,poses:readonly BattlePoint[],biome:BiomeId){
  const pads:BattlePad[]=[],seen=new Set<string>();
  function add(p:BattlePoint,witness:BattlePoint,habitat:BattlePad['habitat'],timber:boolean){
    const key=`${p.x}/${p.y}/${habitat}`;
    if(seen.has(key)||!ambientSafe(w,p,habitat==='water'))return;
    seen.add(key);pads.push({p,witness,habitat,timber});
  }
  for(const witness of poses){
    const base=footing(w,witness,6);if(!base)continue;
    for(const dx of [0,-8,8,-16,16]){
      const p={x:witness.x+dx,y:witness.y},floor=footing(w,p,10);
      if(!floor)continue;
      if(floor.timber&&!footing(w,p,28))continue;
      if(dx&&!footing(w,{x:witness.x+dx/2,y:p.y},Math.abs(dx)/2+4))continue;
      add(p,witness,'floor',floor.timber);
    }
    if(base.timber&&!footing(w,witness,28))continue;
    for(const dx of [-24,24,0,-40,40])for(const dy of [-18,-34,-48]){
      const p={x:witness.x+dx,y:witness.y+dy};
      if(!clearBattleRay(w,witness,p))continue;
      if(flyingSpecies[biome]?.length&&clear(w,p,7,13))add(p,witness,'air',base.timber);
      if(biome==='CORROSIVE'&&clear(w,p,5,9)){
        let iron=0;
        for(let x=p.x-4;x<p.x+4;x++)if(w.mat[(p.y-10)*w.width+x]===METAL)iron++;
        if(iron>=6)add(p,witness,'ceiling',false);
      }
    }
    if(biome==='FLOODED')for(const dx of [-24,24,-40,40])for(const dy of [12,22]){
      const p={x:witness.x+dx,y:witness.y+dy};
      let wet=0;
      for(let x=p.x-5;x<p.x+5;x++)if(w.mat[p.y*w.width+x]===WATER)wet++;
      if(wet>=7&&clear(w,p,6,9)&&clearBattleRay(w,witness,p))add(p,witness,'water',false);
    }
  }
  return pads;
}
