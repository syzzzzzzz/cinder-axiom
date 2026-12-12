import * as M from '../core/materials';
import type { DungeonLab } from './DungeonLab';
import { BOTTLES, type Element } from './AlchemyAnvil';
import { advanceBottle, CAPACITY, clear, factoryDose, release, take,
  type Bottle, type Packet } from './PocketBottlePhysics';

interface Pocket {held:Packet[];flight:Bottle|null}
const pockets=new WeakMap<object,Pocket>();
export function pocketBottleState(d:DungeonLab):Pocket{
  const key=d.run.anvil.bottles;
  let pocket=pockets.get(key);
  if(!pocket){pocket={held:[],flight:null};pockets.set(key,pocket);}
  return pocket;
}
export function clearPocketFlights(d:DungeonLab){pocketBottleState(d).flight=null;}
const ready=(d:DungeonLab)=>d.run.state==='playing'&&!d.wizard.player.dead;
const fillable=[M.WATER,M.OIL,M.ACID,M.BRINE,M.MERCURY];
function aim(d:DungeonLab){
  const p=d.wizard.player,x=p.x+p.width/2,y=p.y+p.height/2;
  const a=Math.atan2(d.wizard.aimY-y,d.wizard.aimX-x);
  const u=Math.cos(a),v=Math.sin(a);
  return {x,y,u,v,mx:x+u*5,my:y+v*5};
}
function near(d:DungeonLab,b:Bottle){
  const {x,y,u,v}=aim(d),dx=b.x-x,dy=b.y-y;
  return dx*dx+dy*dy<=16*16 && dx*u+dy*v>=0 && clear(d.sim.world,x,y,b.x,b.y);
}
export function pickupPocketBottle(d:DungeonLab){
  if(!ready(d))return false;
  const bag=pocketBottleState(d),b=bag.flight;
  if(!b||bag.held.length||(!b.resting&&!b.broken)||!near(d,b))return false;
  bag.held=b.payload;bag.flight=null;
  return true;
}

/** Sweep a narrow intake from the user's hand. Never siphon through a bank or mix two layers. */
export function fillPocketBottle(d:DungeonLab){
  if(!ready(d))return false;
  if(pickupPocketBottle(d))return true;
  const {x,y,u,v}=aim(d),w=d.sim.world,held=pocketBottleState(d).held;
  const before=held.length;
  for(let r=2;r<=14&&held.length<CAPACITY;r++){
    if(!clear(w,x,y,x+u*r,y+v*r))break;
    for(let j=0;j<=6&&held.length<CAPACITY;j++){
      const side=(j%2?1:-1)*Math.ceil(j/2);
      const tx=Math.floor(x+u*r-v*side),ty=Math.floor(y+v*r+u*side);
      if(w.isBedrock(tx,ty))continue;
      const mat=w.mat[ty*w.width+tx];
      if(!fillable.includes(mat)||(held.length&&mat!==held[0].mat))continue;
      if(clear(w,x,y,tx+.5,ty+.5))take(d.sim,tx,ty,held);
    }
  }
  return held.length>before;
}

export function pourPocketBottle(d:DungeonLab){
  if(!ready(d))return false;
  const {x,y,mx,my,u,v}=aim(d),w=d.sim.world,bag=pocketBottleState(d);
  if(!clear(w,x,y,mx,my)||w.mat[Math.floor(my)*w.width+Math.floor(mx)]!==M.AIR)return false;
  if(!bag.held.length){
    const inv=d.run.anvil.bottles,id=BOTTLES.find(k=>inv[k]>0);
    if(!id)return false;
    bag.held=factoryDose(M[id]);inv[id]--;
  }
  const before=bag.held.length;
  for(let r=3;r>=0&&bag.held.length;r--){
    const tx=Math.floor(mx+r*u),ty=Math.floor(my+r*v);
    if(clear(w,mx,my,tx+.5,ty+.5,true))release(d.sim,bag.held,tx,ty);
  }
  return bag.held.length<before;
}

function launch(d:DungeonLab,drop:boolean,prefer?:Element){
  if(!ready(d))return false;
  const bag=pocketBottleState(d),{x,y,mx,my,u,v}=aim(d),w=d.sim.world;
  if(bag.flight||!clear(w,x,y,mx,my))return false;
  const inv=d.run.anvil.bottles;
  const item=prefer&&inv[prefer]>0?prefer:bag.held.length?undefined:BOTTLES.find(k=>inv[k]>0);
  if(!item&&!bag.held.length)return false;
  const payload=item?factoryDose(M[item]):bag.held;
  if(item)inv[item]--;
  else bag.held=[];
  // Starter flasks have a vented stopper. Launch spray comes from the same 24-pixel charge.
  if(item&&!drop){
    const tx=Math.floor(mx),ty=Math.floor(my);
    for(let j=0;j<8;j++){
      if(d.sim.particles.count>=d.sim.particles.budget||!release(d.sim,payload,tx,ty))break;
      const k=(j-3.5)*.19;
      if(!d.sim.particles.lift(ty*w.width+tx,u*2.2-v*k,v*2.2+u*k-.6))break;
    }
  }
  bag.flight={x:mx,y:my,vx:drop?0:u*5,vy:drop?0:v*5-1.45,payload,broken:false,resting:drop};
  return true;
}
export function throwPocketBottle(d:DungeonLab,prefer?:Element){return launch(d,false,prefer);}
export function dropPocketBottle(d:DungeonLab){return launch(d,true);}
export function kickPocketBottle(d:DungeonLab){
  if(!ready(d))return false;
  const b=pocketBottleState(d).flight;
  if(!b||b.broken||!near(d,b))return false;
  const {u,v}=aim(d),mass=1+M.density[b.payload[0].mat]*b.payload.length/CAPACITY;
  b.vx+=u*8/mass;b.vy+=v*8/mass-1.2;b.resting=false;
  return true;
}
export function stepPocketBottles(d:DungeonLab){
  if(!ready(d))return;
  const bag=pocketBottleState(d),b=bag.flight;
  if(!b)return;
  advanceBottle(d.sim,b);
  if(!b.payload.length)bag.flight=null;
}
export function drawPocketBottles(d:DungeonLab,c:CanvasRenderingContext2D){
  const bag=pocketBottleState(d),b=bag.flight,p=d.wizard.player;
  if(!b&&!bag.held.length)return;
  c.save();
  if(b)drawFlask(c,b.x,b.y,b.payload,b.broken);
  if(bag.held.length)drawFlask(c,p.x+(p.facing<0?-2:p.width+2),p.y+6,bag.held,false);
  c.restore();
}
function drawFlask(c:CanvasRenderingContext2D,x:number,y:number,payload:Packet[],broken:boolean){
  const left=Math.floor(x)-2,top=Math.floor(y)-2;
  c.fillStyle='#bbe6ea';
  c.fillRect(left,top+(broken?2:0),5,broken?3:5);
  if(!broken)c.fillRect(left+1,top-2,3,2);
  c.fillStyle='#'+M.properties[payload[0].mat].pigmentRgb.toString(16).padStart(6,'0');
  const h=Math.ceil(3*payload.length/CAPACITY);
  c.fillRect(left+1,top+4-h,3,h);
}
