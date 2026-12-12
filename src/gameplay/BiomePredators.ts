import * as M from '../core/materials';
import type { SimulationEngine } from '../core/SimulationEngine';
import type { Enemy } from './EnemyBody';
import type { Player } from './Player';
import { enemyLineOfSight, put } from './EnemyTerrain';
import { tracePrism, type PrismRay } from './ElementSpells';

type Cue = 'stone' | 'frost' | 'hiss';
type Warn = (k:Cue,x:number,y:number)=>void;
const tells = {
  ARC_DRONE:42, GAS_STALKER:36, ICE_CHARGER:44, PRISM_TURRET:48, CRYSTAL_SPIRIT:33,
} as const;
type Predator = Enemy & {kind:keyof typeof tells};
export const predator = (e:Enemy):e is Predator => Object.hasOwn(tells,e.kind);
export const airborne = (e:Enemy) => e.kind==='FIRE_WISP' || e.kind==='FROST_MOTH' ||
  e.kind==='ARC_DRONE' || e.kind==='CRYSTAL_SPIRIT';

export class BiomePredators {
  private rays: {data:PrismRay[]; life:number}[]=[];
  reset() {this.rays.length=0;}
  step() {
    for(let i=this.rays.length-1;i>=0;i--) if(--this.rays[i].life<=0) this.rays.splice(i,1);
  }
  draw(c:CanvasRenderingContext2D) {
    c.save(); c.lineWidth=1;
    for(const group of this.rays) for(const ray of group.data) {
      c.strokeStyle=ray.depth?'#b283ff':'#93e7ff';
      c.globalAlpha=0.25+0.75*group.life/10; c.beginPath();
      c.moveTo(ray.x,ray.y);c.lineTo(ray.endX,ray.endY);c.stroke();
    }
    c.restore();
  }
  attack(s:SimulationEngine,p:Player,e:Predator,sees:boolean,warn?:Warn) {
    const k=e.kind, x=e.x+e.width/2,y=e.y+e.height/2,dx=p.x+p.width/2-x,dy=p.y+p.height/2-y;
    const dir=Math.sign(dx)||e.lastSide, distance=Math.hypot(dx,dy);
    const low=s.atmosphere.oxygenAt(x,y)<0.36;
    if(k==='GAS_STALKER') {
      e.vx=(sees?dir:Math.sin(e.tick/80))*(low?1.45:0.20);
      if(e.charge) e.vx*=0.25;
    } else if(k==='ICE_CHARGER') {
      if(e.gustTicks>0) {
        e.gustTicks--; e.vx=e.aimX*2.8;
        if(Math.abs(dx)<(p.width+e.width)/2+4 && Math.abs(dy)<(p.height+e.height)/2) {
          if(p.hurt(11,'冰原冲撞')) p.shove(e.aimX*4.6,-1.2);
          e.gustTicks=0;
        }
        return;
      }
      e.vx=sees&&!e.charge?dir*0.42:0;
    } else if(airborne(e)) {
      const hover=k==='ARC_DRONE'?46:28;
      e.vx=sees?(distance>hover+25?dir:distance<hover?-dir:0)*0.55:Math.sin(e.tick/39)*0.22;
      e.vy=sees?Math.max(-0.8,Math.min(0.8,(dy-18)/30)):Math.sin(e.tick/17)*0.25;
    } else e.vx=0;
    const range=k==='GAS_STALKER'?24:k==='ICE_CHARGER'?85:130;
    if(!sees || distance>range || e.timer>0 || e.stains.stunTicks) {e.charge=0;return;}
    if(++e.charge===1) warn?.(k==='GAS_STALKER'?'hiss':k==='ICE_CHARGER'?'stone':'frost',x,y);
    e.aimX=p.x+p.width/2; e.aimY=p.y+p.height/2;
    if(e.charge<tells[k]) return;
    e.charge=0; e.timer=k==='GAS_STALKER'&&!low?170:100;
    if(k==='ICE_CHARGER') {e.aimX=dir;e.gustTicks=23;return;}
    if(k==='ARC_DRONE') {
      // Seek an exposed water surface below the target. Drained dams provide no conductor to charge.
      const w=s.world;
      for(let d=0;d<32;d++) for(let j=0;j<9;j++) {
        const xx=Math.floor(p.x+p.width/2+(j%2?-1:1)*Math.ceil(j/2)*2), yy=Math.floor(p.y+d);
        if(xx<0||xx>=w.width||yy<0||yy>=w.height)continue;
        const i=xx+yy*w.width;
        if(!M.conductiveLiquid(w.mat[i]) || !enemyLineOfSight(s,x,y,xx,yy))continue;
        s.brush(xx,yy,0,M.SPARK);
        return;
      }
    } else if(k==='GAS_STALKER') {
      if(low) {
        for(let j=-4;j<=4;j++)put(s,p.x+p.width/2+j,p.y+1,M.ACID_GAS);
      }
      p.hurt(low?9:2,'毒气潜伏者');
    } else {
      let aim=Math.atan2(dy,dx);
      if(k==='CRYSTAL_SPIRIT') {
        // Attack through a visible crystal near its sightline rather than spawning a fake volley.
        const w=s.world;
        let best=Infinity;
        for(let d=8;d<Math.min(distance,80);d+=2) for(let j=-9;j<=9;j+=3) {
          const xx=Math.floor(x+dx/distance*d-dy/distance*j), yy=Math.floor(y+dy/distance*d+dx/distance*j);
          if(xx<0||xx>=w.width||yy<0||yy>=w.height||w.mat[yy*w.width+xx]!==M.PRISM_CRYSTAL)continue;
          const cost=Math.abs(j)+d/128;
          if(cost<best&&enemyLineOfSight(s,x,y,xx,yy)) {best=cost;aim=Math.atan2(yy+0.5-y,xx+0.5-x);}
        }
      }
      const victim={x:p.x,y:p.y,width:p.width,height:p.height,wet:p.stains.wet,
        hurt:(amount:number,source:string)=>p.hurt(amount,source)};
      const rays=tracePrism(s,x,y,aim,()=>{},
        (a,b)=>a>=p.x&&a<p.x+p.width&&b>=p.y&&b<p.y+p.height?victim:undefined,
        (_victim,power)=>p.hurt(power*(k==='PRISM_TURRET'?0.63:0.4),'晶石折射光束'),undefined,false,true);
      this.rays.push({data:rays,life:10});
    }
  }
}
