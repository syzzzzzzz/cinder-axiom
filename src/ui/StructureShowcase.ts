import { AIR, CRYSTAL, METAL, OIL, STONE, WATER, WOOD } from '../core/materials';
import type { GridWorld } from '../core/GridWorld';
import type { SimulationEngine } from '../core/SimulationEngine';
import type { LightField } from '../render/LightField';

export const STRUCTURE_WORKSHOP = 19;
export function seedStructureWorkshop(w:GridWorld) {
  const box=(x:number,y:number,width:number,height:number,m:number)=>{
    for(let j=y;j<y+height;j++)for(let i=x;i<x+width;i++)w.set(i,j,m);
  };
  box(24,227,432,43,STONE); // Real connection to the bottom anchors the atelier.
  // Hang the load from an L-shaped bank support, clear of the basin on release.
  // The original centered post caught the falling beam above the pool.
  box(31,168,5,59,STONE);
  box(190,168,5,59,STONE);
  box(36,182,154,45,WATER);
  box(38,76,6,151,WOOD);
  box(44,76,14,9,WOOD);
  box(58,76,96,9,WOOD);
  box(114,64,30,12,STONE);
  box(135,58,9,6,CRYSTAL);
  box(210,165,5,62,STONE);
  box(329,177,5,50,METAL);
  box(435,166,5,61,STONE);
  box(215,182,114,45,WATER);
  box(334,185,101,42,OIL);
  box(235,125,8,102,STONE);
  box(385,128,11,99,STONE);
  box(236,119,6,6,CRYSTAL);
  box(387,122,7,6,CRYSTAL);
  // A second, lighter suspended masonry piece strikes water before it meets the basin floor.
  box(329,98,5,79,METAL);
  box(273,98,56,5,METAL);
  box(275,103,4,21,WOOD);
  box(266,124,22,8,STONE);
}
export function lightStructureWorkshop(f:LightField) {
  f.point(239,120,112,211,255,43);
  f.point(389,124,255,147,54,47);
  f.point(49,87,252,175,84,45);
}
export function cutStructureWorkshop(s:SimulationEngine) {
  for(let y=76;y<85;y++)for(let x=49;x<58;x++) s.brush(x,y,0,AIR);
  for(let y=110;y<=115;y++)for(let x=275;x<279;x++) s.brush(x,y,0,AIR);
  return true;
}
