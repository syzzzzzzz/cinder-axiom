import type { SimulationEngine } from '../../core/SimulationEngine';
import type { DungeonLab } from '../DungeonLab';
import type { TowerLayout } from '../TowerGen';
import { hash } from '../RewardDealer';
import { hallBox } from '../PhysicalBossHall';
import { brushes, ink } from '../DungeonBackdrop';
import { assertBossLandings } from '../DungeonLandings';
import { reinforceDungeon } from '../DungeonFoundations';
import { registerOneWayPlatforms } from '../Player';
import { nativeStats, type NativeKind } from '../enemies/AbyssNativeEnemies';
import * as M from '../../core/materials';

export const habitats = [
  ['superconducting_vacuum_well','超导真空井','FROZEN_VAULT','vacuum_arc_jelly','rail_anchor_golem'],
  ['pressurized_brine_trench','高压卤水裂渊','FLOODED','halite_crust_crab','jet_siphon_worm'],
  ['vitrified_cinder_kiln','余烬硅玻璃炉膛','FOUNDRY','molten_silica_form','kiln_focus_eye'],
] as const;
export type NativeZone = { x:number; y:number; breached:boolean; timer:number; shards:number };
export type Habitat = {id:typeof habitats[number][0]; zones:NativeZone[]; index:number};
export function nativeIndex(seed:string,n:number) {
  if(n<7) return -1;
  if(n<10) return n-7;
  return n%2 ? -1 : n===10 ? -1 : (hash(seed+'|strata')+n/2)%3;
}

// The route descends through three pressure locks. Each habitat owns its raster, hazards and population.
export function* nativeSteps(s:SimulationEngine,seed:string,depth:number,index:number) {
  const [id,title,biomeId,a,b]=habitats[index], salt=hash(seed+'|'+depth);
  const native:Habitat={id,index,zones:[]};
  yield 'terrain' as const;
  s.resize(1120,672);
  const w=s.world, bg=brushes(w), box=hallBox.bind(null,s);
  const spawn={x:80,y:148},exit={x:940,y:563,width:44,height:29};
  const t:TowerLayout={native,biomeId,title,depth,spawn,exit,rooms:[],weakPoints:[],fixtures:[],enemies:[],
    metalNodes:[],dripNodes:[],entities:[],chests:[],oneWayPlatforms:[],pools:[],
    testSpot:{...spawn,aimX:245,aimY:140},riggingStation:{x:152,y:155}};
  const wall=[M.CERAMIC,M.METAL,M.OBSIDIAN][index];
  const color=[ink([8,12,37]),ink([7,39,46]),ink([33,18,22])][index];
  const vein=[ink([32,107,129]),ink([137,99,55]),ink([168,64,23])][index];
  bg.rect(32,48,1056,576,color);
  for(const x of [24,1088]) box(x,32,8,600,M.OBSIDIAN);
  for(const y of [40,624]) box(24,y,1072,8,M.OBSIDIAN);
  for(let i=0;i<46;i++){
    const x=48+i*22;
    for(let j=0;j<9;j++){
      const y=51+j*64;
      const off=(salt>>>((i+j)%21))%17;
      bg.line(x,y,x+(index?off:0),y+56,vein);
      bg.rect(x-2,y,5,3,vein);
    }
  }
  yield 'fixtures' as const;
  function mob(kind:NativeKind,x:number,foot:number) {
    const [width,h]=nativeStats[kind];
    t.enemies.push({kind,x:x-(width>>1),y:foot-h});
  }
  for(let row=0;row<4;row++) {
    const y=160+144*row, right=row%2===0;
    const x=354+((salt>>>(row*4))&15)*18;
    const left=right || row===3 ? 32 : 148;
    box(left,y,right || row!==3 ? 940 : 1056,10,wall);
    t.rooms.push({x:left,y:y-98,width:940,height:98});
    native.zones.push({x,y,breached:false,timer:0,shards:0});
    if(row<3) {
      const ledge=right?1010:56;
      for(let n=1;n<=2;n++) box(ledge+(n%2)*18,y+n*48,53,5,wall);
    }
    if(index===0) {
      box(x-115,y,230,4,M.METAL);
      box(x-115,y-84,230,4,M.CERAMIC);
      for(const a of [x-116,x+112]) {
        box(a,y-84,4,56,M.CERAMIC);
        box(a,y-28,4,28,M.GLASS);
      }
      t.weakPoints.push({x:x-116,y:y-28,width:4,height:28,material:M.GLASS});
      for(let a=x-110;a<x+110;a++) w.temp[y*w.width+a]=-96;
      bg.rect(x-111,y-76,222,3,ink([66,223,247]));
      mob(a,x-30,y-16); mob(b,x+58,y);
    } else if(index===1) {
      box(x-100,y,200,45,M.CERAMIC);
      box(x-96,y,192,38,M.BRINE);
      box(x-96,y,192,6,M.WATER);
      t.pools.push({x:x-96,y,width:192,height:38,material:M.BRINE});
      box(x+100,y-76,60,76,M.METAL); box(x+106,y-70,48,62,M.BRINE);
      box(x+100,y-20,6,10,M.STONE);
      t.weakPoints.push({x:x+100,y:y-20,width:6,height:10,material:M.STONE});
      for(let a=x-96;a<x+96;a+=14) box(a,y+35,3,3,M.CRYSTAL);
      mob(a,x-55,y+32);mob(b,x+53,y+22);
    } else {
      box(x-95,y,190,10,M.AIR);
      box(x-95,y,190,4,M.GLASS);
      box(x-95,y+36,190,6,M.OBSIDIAN);
      box(x-95,y+22,190,14,M.LAVA);
      box(x-95,y+13,190,9,M.SAND);
      for(const a of [x-95,x+91]) box(a,y+4,4,34,M.GLASS);
      for(let j=13;j<22;j++) w.temp.fill(1000,(y+j)*w.width+x-90,(y+j)*w.width+x+90);
      box(x+115,y-70,7,70,M.GLASS);
      box(x+34,y-62,39,6,M.GLASS);
      t.pools.push({x:x-95,y:y+22,width:190,height:14,material:M.LAVA});
      mob(a,x-44,y); mob(b,x+52,y-31);
    }
    if(row===1 || row===2) t.chests.push({x:row===1?805:223,y:y-4});
    yield 'art' as const;
  }
  w.lockOuterShell(24,32);
  assertBossLandings(w,spawn,[exit]);
  reinforceDungeon(w,t);registerOneWayPlatforms(w,[]);
  s.dirty.curr.rect(0,0,w.width-1,w.height-1);
  return t;
}
export function prepareHabitat(d:DungeonLab) {
  const h=d.tower?.native;
  if(h?.index===0) for(const q of h.zones) d.sim.atmosphere.seedChamber(q.x-112,q.y-80,224,80,.08);
}

export function stepHabitat(d:DungeonLab) {
  const h=d.tower?.native;
  if(!h) return;
  const s=d.sim,w=s.world,p=d.wizard.player;
  for(const q of h.zones) {
    const {x,y}=q, dx=p.x-x, dy=p.y-y;
    const inside=Math.abs(dx)<112 && dy>=-80 && dy<0;
    const at=(a:number,b:number)=>w.mat[(y+b)*w.width+x+a];
    if(h.index===0) {
      if(!q.breached) {
        for(let j=-27;j<0;j++) if(!at(-114,j)||!at(113,j)) {q.breached=true;break;}
        if(q.breached) s.atmosphere.seedChamber(x-112,y-80,224,80,.95);
        else if(inside) {
          d.wizard.wands.tuning.cooling*=.2;
          const wpn=d.wizard.wands.slots[d.wizard.wands.selected];
          if(wpn.rig && wpn.cooldown) wpn.heat=Math.min(100,(wpn.heat??0)+.18);
        }
      }
      const pull=(o:{x:number;y:number;vy:number})=>{
        const a=Math.floor(o.x);
        if(Math.abs(a-x)<112 && y-o.y>0 && y-o.y<70 && w.temp[y*w.width+a]<165) o.vy+=.44;
      };
      for(const shot of d.wizard.wands.inFlight) if(shot.rig?.PAYLOAD==='iron') pull(shot);
      const ps=s.particles;
      for(let k=0;k<ps.count;k++) {
        const j=ps.active[k];
        if(ps.mat[j]!==M.IRON) continue;
        const o={x:ps.x[j],y:ps.y[j],vy:ps.vy[j]};pull(o);ps.vy[j]=o.vy;
      }
    } else if(h.index===1) {
      if(Math.abs(dx)<95 && dy>=-5 && dy<35) p.vy=Math.max(-2,p.vy-.44);
      if(!q.breached && at(102,-15)!==M.STONE) {q.breached=true;q.timer=240;}
      if(q.timer>0){
        q.timer--;
        s.brush(x+93-q.timer%88,y-15,2,M.BRINE);
        if(inside && dy>-33) p.vx-=1.75;
      }
    } else {
      if(!q.breached) for(let j=-90;j<=90;j+=2) {
        const m=at(j,-1);
        if(m===M.WATER||m===M.CRYO_GEL||!at(j,1)||inside && p.diving && dy>-20) {
          q.breached=true; q.shards=65;
          for(let a=-90;a<90;a++) for(let b=0;b<4;b++){
            const i=(y+b)*w.width+x+a;
            if(w.mat[i]!==M.GLASS) continue;
            if(a%6===0 && b===1) s.particles.lift(i,a*.024,-3);
            else w.set(x+a,y+b,M.AIR,true);
          }
          break;
        }
      }
      if(q.shards>0 && --q.shards%15===0 && inside && dy>-42) p.hurt(14,'玻璃碴');
    }
  }
}

export function nativeTower(d:DungeonLab) {
  const {seed,floor}=d.run, i=nativeIndex(seed,floor);
  if(i<0) return;
  const gen=nativeSteps(d.sim,seed,floor,i);
  let item=gen.next();
  while(!item.done) item=gen.next();
  return item.value;
}
