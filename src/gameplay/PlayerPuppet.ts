import type { SimulationEngine } from '../core/SimulationEngine';
import type { AirflowField } from '../physics/AirflowField';
import type { Player } from './Player';
import type { Wands } from './Wands';
import { wandColor } from './WandBelt';
import { clear } from './PocketBottlePhysics';

const SEGMENT=1.42, POINTS=7, TAU=Math.PI*2;
const cache=new WeakMap<Player,PlayerPuppet>();
export function playerPuppet(p:Player){
  let puppet=cache.get(p);
  if(!puppet){puppet=new PlayerPuppet(p);cache.set(p,puppet);}
  return puppet;
}
export function resetPuppet(p:Player){cache.delete(p);}

/** Pixel-space interpolation around the centres of the moving 4×4 MAC cells. */
function sample(f:AirflowField,x:number,y:number,horizontal:boolean){
  const u=(x-f.originX-2)/4,v=(y-f.originY-2)/4,i=Math.floor(u),j=Math.floor(v);
  const a=f.originX+4*i+2,b=f.originY+4*j+2,p=u-i,q=v-j;
  if(horizontal)return (1-q)*((1-p)*f.velocityX(a,b)+p*f.velocityX(a+4,b))+
    q*((1-p)*f.velocityX(a,b+4)+p*f.velocityX(a+4,b+4));
  return (1-q)*((1-p)*f.velocityY(a,b)+p*f.velocityY(a+4,b))+
    q*((1-p)*f.velocityY(a,b+4)+p*f.velocityY(a+4,b+4));
}

/** World-space streaks live at most four motion ticks; old entries cannot outlive a teleport. */
export class MotionInk {
  readonly capacity=96;
  readonly x=new Float32Array(this.capacity);
  readonly y=new Float32Array(this.capacity);
  readonly endX=new Float32Array(this.capacity);
  readonly endY=new Float32Array(this.capacity);
  readonly kind=new Uint8Array(this.capacity);
  readonly life=new Uint8Array(this.capacity);
  private next=0;
  add(x:number,y:number,u:number,v:number,kind:number){
    const i=this.next;
    this.next=(i+1)%this.capacity;
    this.x[i]=x;this.y[i]=y;this.endX[i]=u;this.endY[i]=v;
    this.kind[i]=kind;this.life[i]=4;
  }
  tick(){
    for(let i=0;i<this.capacity;i++)if(this.life[i])this.life[i]--;
  }
}

export class PlayerPuppet {
  readonly ink=new MotionInk();
  readonly trim=new Uint8Array(POINTS);
  readonly x=new Float64Array(POINTS);
  readonly y=new Float64Array(POINTS);
  private readonly oldX=new Float64Array(POINTS);
  private readonly oldY=new Float64Array(POINTS);
  private map?:SimulationEngine['world'];
  private grounded=false;
  private hp=0;
  private scaleVelocity=0;
  private castCount=0;
  private lastX=0;
  private lastY=0;
  private aimX=0;
  private aimY=0;
  gemColor='#95fff1';
  stride=0;
  gait=0;
  recoil=0;
  stretch=1;
  angle=0;
  flash=0;
  roll=0;
  kick=0;
  facing=1;
  constructor(p:Player){this.place(p,0);}
  private place(p:Player,casts:number){
    this.lastX=p.x;this.lastY=p.y;this.grounded=p.grounded;
    this.castCount=casts;this.hp=p.hp;this.facing=p.facing;
    this.scaleVelocity=this.gait=this.stride=this.recoil=this.flash=this.roll=this.kick=0;
    this.stretch=1;
    this.ink.life.fill(0);this.trim.fill(0);
    this.x.fill(p.x+3);this.y.fill(p.y+6);
    this.oldX.set(this.x);this.oldY.set(this.y);
  }
  private readonly streak=(x:number,y:number,vx:number,vy:number,ember=false)=>{
    this.ink.add(x-vx,y-vy,x,y,ember ? 6 : 3);
  };
  step(s:SimulationEngine,p:Player,w:Wands,aimX:number,aimY:number,fired:boolean,steering=false,aiming=false){
    if(this.map!==s.world||Math.abs(p.x-this.lastX)>16||Math.abs(p.y-this.lastY)>16){
      this.map=s.world;this.place(p,w.casts);
    }
    this.gemColor = wandColor(w.slots[w.selected]);
    const dx=p.x-this.lastX,dy=p.y-this.lastY,cx=p.x+3;
    this.flash=this.hp>p.hp?2:Math.max(0,this.flash-1);
    this.hp=p.hp;
    const moving=p.grounded&&!p.rolling&&Math.abs(dx)>.01;
    if(moving)this.gait=(this.gait+dx*TAU/13)%TAU;
    this.stride=moving?Math.min(1,Math.abs(dx)*1.25):this.stride*.58;
    if(this.grounded&&!p.grounded&&p.vy<0)this.scaleVelocity=.17;
    if(!this.grounded&&p.grounded)this.scaleVelocity=-.22;
    this.scaleVelocity=(this.scaleVelocity+(1-this.stretch)*.32)*.74;
    this.stretch=Math.max(.78,Math.min(1.2,this.stretch+this.scaleVelocity));
    this.grounded=p.grounded;
    this.recoil=fired||w.casts>this.castCount?1:this.recoil*.65;
    this.castCount=w.casts;
    // Travel direction owns the silhouette. Keep the wand independent, including backward fire.
    // When stopped, only a new aim or active shot can turn the hood; a stale cursor cannot snap it back.
    const gunFacing=aimX<cx?-1:1;
    const changedAim=aimX!==this.aimX||aimY!==this.aimY;
    if(steering||p.rolling||p.kicking)this.facing=p.facing;
    else if(changedAim||aiming||fired)this.facing=gunFacing;
    this.aimX=aimX;this.aimY=aimY;
    this.angle=Math.atan2(aimY-p.y-5,aimX-cx)-gunFacing*this.recoil*.27;
    this.ink.tick();
    if(p.jetting&&!p.hotJet){
      const boots=p.y+p.height,spread=(Math.floor(boots)&3)*.35;
      this.ink.add(cx-1.5,boots,cx-2-spread,boots+2,5);
      this.ink.add(cx+1.5,boots,cx+2+spread,boots+3,5);
    }
    if(p.rolling){
      this.roll++;
      this.ink.add(cx-dx,p.y+7-dy,cx,p.y+7,1);
      this.ink.add(cx-dx*1.6,p.y+10-dy,cx,p.y+9,1);
    }else this.roll=0;
    if(p.kicking){
      this.kick++;
      const h=this.kick*1.5;
      this.ink.add(cx+p.facing*(4+h),p.y+11-h,cx+p.facing*(6+h),p.y+9-h,2);
    }else this.kick=0;
    if(this.recoil>.17){
      const a=this.angle;
      this.ink.add(cx+4*Math.cos(a),p.y+6+4*Math.sin(a),cx+10*Math.cos(a),p.y+6+10*Math.sin(a),4);
    }
    w.visitTrails(this.streak);
    this.drape(s,p,dx,dy);
    this.lastX=p.x;this.lastY=p.y;
  }
  private drape(s:SimulationEngine,p:Player,dx:number,dy:number){
    const x=this.x,y=this.y,ox=this.oldX,oy=this.oldY,f=s.airflow;
    x[0]=p.x+3-1.5*this.facing;y[0]=p.y+(this.roll?8:5);
    for(let i=1;i<POINTS;i++){
      const a=x[i],b=y[i],wind=f.couplingEnabled ? .26 : 0;
      const u=(a-ox[i])*.81-dx*.12+wind*sample(f,a,b,true)-.055*this.facing;
      const v=(b-oy[i])*.81-dy*.08+wind*sample(f,a,b,false)+.12;
      ox[i]=a;oy[i]=b;
      x[i]+=Math.max(-3,Math.min(3,u));
      y[i]+=Math.max(-3,Math.min(3,v));
    }
    for(let pass=0;pass<2;pass++)for(let i=1;i<POINTS;i++){
      const a=x[i-1],b=y[i-1],u=x[i]-a,v=y[i]-b;
      const len=Math.hypot(u,v),k=pass===0 ? .35+.65*SEGMENT/(len||1):SEGMENT/(len||1);
      const tx=a+(len?u*k:-this.facing*SEGMENT),ty=b+v*k;
      if(clear(s.world,a,b,tx,ty)){
        x[i]=tx;y[i]=ty;
      }else{
        x[i]=ox[i]=a;y[i]=oy[i]=b;
      }
      if(pass===1)this.trim[i]=Number(clear(s.world,a+this.facing,b,x[i]+this.facing,y[i]));
    }
  }
}
