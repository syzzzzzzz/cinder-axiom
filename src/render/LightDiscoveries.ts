import { AIR, BURNING, LAVA, SMOKE, STEAM, THERMITE } from '../core/materials';
import type { GridWorld } from '../core/GridWorld';
import { emitDiscovery, type DiscoveryId } from '../progression/DiscoverySignals';
import type { LightField } from './LightField';
import type { Pin } from './ProbePhotometer';

type View = { x: number; y: number; width: number; height: number };
type Sample = { id: DiscoveryId; x: number; y: number };
const id = 105;
const directions = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]];
const index = (w: GridWorld,x: number,y: number) => x+y*w.width;
const local = (v: View,x: number,y: number) => ((y-v.y)*v.width+x-v.x)*4;
const inside = (v: View,x: number,y: number) =>
  x>=v.x&&y>=v.y&&x<v.x+v.width&&y<v.y+v.height;

function sight(w: GridWorld,x: number,y: number,a: number,b: number) {
  const n=Math.max(Math.abs(a-x),Math.abs(b-y));
  for(let k=1;k<n;k++){
    const j=index(w,Math.round(x+(a-x)*k/n),Math.round(y+(b-y)*k/n));
    if((w.lightMetaRGBA[j]>>>24)>200)return false;
  }
  return true;
}

function corner(w: GridWorld, f: LightField,v: View): Sample | undefined {
  // The paired lab's olive L-gallery, not a global "GI enabled" trigger.
  const x0=Math.floor(w.width*.62), y0=Math.floor(w.height*.13);
  const x=x0+51,y=y0+15,sx=x0+17,sy=y0+47;
  if(!inside(v,x,y)||!inside(v,sx,sy)||w.mat[index(w,x,y)]!==AIR||sight(w,x,y,sx,sy))return;
  if(Math.max(...f.meta.subarray(local(v,sx,sy),local(v,sx,sy)+3))<100)return;
  // Reject a hole that lets a direct emitter reach the receiver.
  for(let yy=v.y;yy<v.y+v.height;yy++)for(let xx=v.x;xx<v.x+v.width;xx++){
    const j=local(v,xx,yy);
    if(Math.max(f.meta[j],f.meta[j+1],f.meta[j+2])>28&&sight(w,xx,yy,x,y))return;
  }
  return {id:'L05',x,y};
}

function mist(w: GridWorld,v: View,x: number,y: number): Sample | undefined {
  for(const [dx,dy] of directions){
    let gas=0;
    for(let t=1;t<=72;t++){
      const a=x+t*dx,b=y+t*dy;
      if(!inside(v,a,b))break;
      const i=index(w,a,b),m=w.mat[i];
      if((w.lightMetaRGBA[i]>>>24)>200)break;
      if(m!==SMOKE&&m!==STEAM)continue;
      if(++gas>=20)return {id:'L08',x:a,y:b};
    }
  }
}

function hotSource(w: GridWorld,v: View,x: number,y: number): Sample | undefined {
  for(const [dx,dy] of directions){
    const a=x+8*dx,b=y+8*dy;
    if(inside(v,a,b)&&w.mat[index(w,a,b)]===AIR&&sight(w,x,y,a,b))return {id:'L09',x:a,y:b};
  }
}

/** Queue only physics-qualified witnesses, then demand an actual linear-light GPU readback. */
export class LightDiscoveries {
  private next=0;
  private serial=1;
  private world?: GridWorld;
  private done=new Set<DiscoveryId>();
  private pending=new Map<number,{sample:Sample; expires:number}>();

  reset() { this.world=undefined; this.pending.clear(); this.done.clear(); this.next=0; }

  probe(now:number,w:GridWorld,f:LightField,v:View,ambient:number,gi:boolean,lab:boolean):Pin|undefined {
    if(w!==this.world){
      this.world=w;this.pending.clear();this.done.clear();this.next=0;
    }
    if(now<this.next)return;
    this.next=now+350;
    for(const [key,row] of this.pending)if(row.expires<now)this.pending.delete(key);
    let sample=gi&&lab&&!this.done.has('L05')?corner(w,f,v):undefined;
    const wantMist=gi&&!this.done.has('L08'),wantHot=!this.done.has('L09');
    if(!sample&&(wantMist||wantHot)){
      let tested=0;
      const [left,top,right,bottom]=f.ambientZone;
      scan: for(let y=v.y;y<v.y+v.height;y+=2)for(let x=v.x;x<v.x+v.width;x+=2){
        const i=index(w,x,y),j=local(v,x,y),m=w.mat[i];
        if(Math.max(f.meta[j],f.meta[j+1],f.meta[j+2])<155)continue;
        const vx=x-v.x,vy=y-v.y;
        const lit=vx>=left&&vx<right&&vy>=top&&vy<bottom?ambient*f.ambientScale:ambient;
        if(wantHot&&lit<=.065&&(m===LAVA||(m===THERMITE&&(w.flags[i]&BURNING))))sample=hotSource(w,v,x,y);
        if(!sample&&wantMist&&tested++<28)sample=mist(w,v,x,y);
        if(sample)break scan;
      }
    }
    if(!sample)return;
    const generation=this.serial++;
    this.pending.set(generation,{sample,expires:now+4000});
    return {id,generation,x:sample.x,y:sample.y};
  }

  accept(pin:number,generation:number,lux:number,green:number) {
    if(pin!==id)return false;
    const row=this.pending.get(generation);
    this.pending.delete(generation);
    if(!row||!this.world||this.done.has(row.sample.id))return true;
    const type=row.sample.id;
    const qualifies=type==='L05'?lux>.0005&&green>.40:type==='L08'?lux>.006:lux>.025;
    if(qualifies && emitDiscovery(this.world,type,row.sample.x,row.sample.y)) this.done.add(type);
    return true;
  }
}
