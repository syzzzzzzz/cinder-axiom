import { AIR, BURNING, ICE, GLASS, properties } from '../../core/materials';
import type { GridWorld } from '../../core/GridWorld';

type Point={x:number;y:number};
export const MIN_KEY_BRAKE=24;
const PREFERRED_BRAKE=36;
// A real 6x12 actor must be able to stop on either side. An apparent graph node at the edge
// of a bridge is not enough: reject flames, oil, ice, breakable planks and unsupported ledges.
const foundation=Uint8Array.from(properties,p=>+(p.id!==AIR&&p.id!==ICE&&p.id!==GLASS&&p.loadBearing&&
  p.phase==='SOLID'&&!p.looseGrain&&p.fractureStrength>=.24&&!Number.isFinite(p.ignitionTemp)));
export function keyLanding(w:GridWorld,p:Point,max=PREFERRED_BRAKE){
  const {x,y}=p,{width,height,mat,flags,temp}=w;
  if(!Number.isInteger(x)||!Number.isInteger(y)||x<3||x>width-3||y<12||y+4>height)return {left:0,right:0};
  const safe=(col:number)=>{
    if(col<0||col>=width)return false;
    for(let b=y-12;b<y;b++)if(mat[b*width+col]!==AIR)return false;
    for(let b=y;b<y+4;b++){
      const i=b*width+col;
      if(!foundation[mat[i]]||flags[i]&BURNING||temp[i]>75)return false;
    }
    return true;
  };
  for(let col=x-3;col<x+3;col++)if(!safe(col))return {left:0,right:0};
  let left=0,right=0;
  while(left<max&&safe(x-4-left))left++;
  while(right<max&&safe(x+3+right))right++;
  return {left,right};
}
export function bestKeyLanding(w:GridWorld,points:readonly Point[],score:(p:Point)=>number){
  return points.map(p=>({p,...keyLanding(w,p)})).filter(a=>Math.min(a.left,a.right)>=MIN_KEY_BRAKE)
    .sort((a,b)=>Math.min(b.left,b.right)-Math.min(a.left,a.right)||score(a.p)-score(b.p))[0]?.p;
}
