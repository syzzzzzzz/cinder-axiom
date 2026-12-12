import * as M from '../core/materials';
import type { GridWorld } from '../core/GridWorld';
import type { SimulationEngine } from '../core/SimulationEngine';

export const CAPACITY=24;
const lanes=['mat','flags','life','temp','tempFraction','phaseHeat','moisture','acidStrength',
  'flowDir','colorRGBA','lightMetaRGBA','charge','burn'] as const;
export type Packet=Record<typeof lanes[number],number>;
export type Bottle={x:number;y:number;vx:number;vy:number;payload:Packet[];broken:boolean;resting:boolean};
export function factoryDose(mat:number):Packet[] {
  const a:Packet[]=[];
  for(let i=0;i<CAPACITY;i++)a.push({
    mat,flags:0,life:M.aging[mat],temp:M.startTemperature[mat],tempFraction:0,phaseHeat:0,
    moisture:0,acidStrength:mat===M.ACID?255:0,flowDir:0,colorRGBA:M.color(mat,i,0),
    lightMetaRGBA:M.meta(mat),charge:0,burn:0,
  });
  return a;
}
export function take(sim:SimulationEngine,x:number,y:number,payload:Packet[]){
  const w=sim.world,i=y*w.width+x;
  w.settleClimate?.(i);
  const packet={} as Packet;
  for(const lane of lanes)packet[lane]=w[lane][i];
  packet.flags &= ~M.MOVED;
  w.set(x,y,M.AIR);
  if(w.mat[i]!==M.AIR)return;
  payload.push(packet);
  sim.dirty.touch(x,y);
  sim.changed=true;
}

function blocked(w:GridWorld,x:number,y:number,empty:boolean){
  if(w.isBedrock(x,y))return true;
  const m=w.mat[y*w.width+x];
  return m!==M.AIR && (empty || M.phase[m]===M.SOLID || M.phase[m]===M.POWDER);
}

/** Supercover traversal, also reject diagonal cuts between single-pixel contacts. */
export function clear(w:GridWorld,x0:number,y0:number,x1:number,y1:number,empty=false){
  if(!Number.isFinite(x0+y0+x1+y1))return false;
  let x=Math.floor(x0),y=Math.floor(y0);
  const endX=Math.floor(x1),endY=Math.floor(y1);
  const dx=x1-x0,dy=y1-y0,sx=Math.sign(dx),sy=Math.sign(dy);
  let tx=dx?(x+(sx>0?1:0)-x0)/dx:Infinity;
  let ty=dy?(y+(sy>0?1:0)-y0)/dy:Infinity;
  if(blocked(w,x,y,empty))return false;
  while(x!==endX||y!==endY){
    const stepX=x!==endX&&(y===endY||tx<=ty);
    const stepY=y!==endY&&(x===endX||ty<=tx);
    if(stepX&&stepY&&(blocked(w,x+sx,y,empty)||blocked(w,x,y+sy,empty)))return false;
    if(stepX){x+=sx;tx+=1/Math.abs(dx);}
    if(stepY){y+=sy;ty+=1/Math.abs(dy);}
    if(blocked(w,x,y,empty))return false;
  }
  return true;
}

export function release(sim:SimulationEngine,payload:Packet[],x:number,y:number){
  const w=sim.world,i=y*w.width+x;
  if(w.isBedrock(x,y)||w.mat[i]!==M.AIR||!payload.length)return false;
  const packet=payload[payload.length-1];
  w.set(x,y,packet.mat);
  if(w.mat[i]!==packet.mat)return false;
  for(const lane of lanes)w[lane][i]=packet[lane];
  sim.dirty.touch(x,y);
  sim.changed=true;
  payload.pop();
  return true;
}

// Scratch storage is shared only within a synchronous spill, never persisted between ticks.
const queue=new Uint8Array(121),seen=new Uint8Array(121);
/** Four-connected flood from the shattered mouth. Retry unsent packets if the cavity fills. */
export function drain(sim:SimulationEngine,b:Bottle){
  const w=sim.world,cx=Math.floor(b.x),cy=Math.floor(b.y);
  let head=0,tail=0;
  seen.fill(0);
  function add(k:number){
    if(!seen[k]){queue[tail++]=k;seen[k]=1;}
  }
  add(60);
  while(head<tail&&b.payload.length){
    const k=queue[head++],col=k%11,x=cx+col-5,y=cy+Math.floor(k/11)-5;
    if(blocked(w,x,y,false))continue;
    release(sim,b.payload,x,y);
    if(k<110)add(k+11);
    if(col>0)add(k-1);
    if(col<10)add(k+1);
    if(k>=11)add(k-11);
  }
}

export function advanceBottle(sim:SimulationEngine,b:Bottle){
  const w=sim.world;
  if(!b.broken){
    const immersed=M.phase[w.mat[Math.floor(b.y)*w.width+Math.floor(b.x)]]===M.LIQUID;
    if(immersed){b.vx*=.86;b.vy*=.86;}
    b.vy=Math.min(7,b.vy+(immersed?.045:.18));
    const steps=Math.ceil(Math.max(1,Math.hypot(b.vx,b.vy)*2));
    for(let n=0;n<steps;n++){
      const x=b.x+b.vx/steps,y=b.y+b.vy/steps;
      if(!clear(w,b.x,b.y,x,y)){
        if(!b.resting||Math.hypot(b.vx,b.vy)>3)b.broken=true;
        b.vx=b.vy=0;
        break;
      }
      b.x=x;b.y=y;
    }
  }
  if(b.broken)drain(sim,b);
}
