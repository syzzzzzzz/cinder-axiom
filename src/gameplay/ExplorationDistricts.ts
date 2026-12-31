import type { CoreRect, WalkPoint } from './RouteSearch';

export type ExplorationDistrict=CoreRect & {id:string};
// These districts follow the ecology's authored landmark and peripheral architecture; they are
// not tied to an incident seed or pixel-colour heuristic. Actual navigation still certifies each spot.
const sectors:Record<string,readonly [string,number,number,number,number][]>= {
  MINES:[['upper-hoist',.62,.09,.96,.46]],
  FLOODED:[['east-reservoir',.63,.24,.96,.94]],
  CORROSIVE:[['lower-vent',.46,.63,.77,.94]],
  FOUNDRY:[['deep-slag-vault',.64,.58,.96,.94],['slag-disposal',.64,.43,.96,.58]],
  FROZEN_VAULT:[['upper-cold-store',.40,.07,.78,.49],['deep-oil-store',.73,.54,.96,.94]],
  CRYSTAL_HALL:[['undercrypt',.38,.69,.73,.96]],
};
export function districtBounds(biome:string|undefined,width:number,height:number):ExplorationDistrict[]{
  return (sectors[biome??'']??[]).map(([id,left,top,right,bottom])=>({id,x:left*width,y:top*height,
    width:(right-left)*width,height:(bottom-top)*height}));
}
export function districtAt(districts:readonly ExplorationDistrict[],p:WalkPoint){
  return districts.find(r=>p.x>=r.x&&p.x<=r.x+r.width&&p.y>=r.y&&p.y<=r.y+r.height);
}
