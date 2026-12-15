import * as M from '../../core/materials';
import type { DungeonLab } from '../DungeonLab';
import type { PartId, Rig } from '../ModularWeapons';
import { line, partName } from '../../i18n/Expedition';
import { announce } from '../Expedition';
import { finish, prize } from './EventRewards';
import type { EventSite } from './RandomEventRegistry';

function give(d:DungeonLab,q:EventSite,id:PartId) {
  prize(d,q,id);
  finish(d,q,partName(id));
}
function fail(d:DungeonLab,q:EventSite) {
  finish(d,q,line('机关损毁','Device lost'),true);
}
function clear(d:DungeonLab,q:EventSite,l:number,r:number,b:number,h:number) {
  for(let i=l;i<=r;i++) for(let j=b;j<=h;j++) d.sim.world.set(q.x+i,q.y-j,M.AIR,true);
  d.sim.dirty.curr.rect(q.x+l,q.y-h,q.x+r,q.y-b);
}
function bell(d:DungeonLab,q:EventSite) {
  const now=d.run.activeTicks,dt=now-(q.last??-100);
  if(dt<12) return;
  q.last=now;q.progress=Math.abs(dt-60)<=20?q.progress+1:1;
  d.onAudioCue?.('heavy',q.x,q.y);
  for(const e of d.enemies.targets) if(Math.hypot(e.x-q.x,e.y-q.y)<130) {
    e.vx=Math.sign(q.x-e.x)*2;e.vy=-1;
  }
  if(q.progress===3) give(d,q,'reverse');
}
function align(q:EventSite,left:boolean) { q.progress^=left?1:2; }
export function impactExpanded(d:DungeonLab,q:EventSite,x:number,rig:Rig,blast:number,slam:number){
  const magnetic=rig.FIELD_MOD==='magnet', flux=rig.FIELD_MOD==='flux';
  switch(q.id){
    case 'resonance_bell_shrine': if(slam||blast) bell(d,q);break;
    case 'prism_beam_lock':if(magnetic) align(q,x<q.x);break;
    case 'eddy_brake_pendulum':if(flux) q.powered=70;break;
    case 'fragile_stalactite_nest':
      if(magnetic) give(d,q,'prism');else if(blast&&!q.quenched) fail(d,q);
      break;
    case 'siphon_oil_cistern':if(blast) clear(d,q,0,0,6,8);break;
    case 'counterweight_bridge':if(rig.PAYLOAD==='iron') q.progress+=4;break;
    case 'thermite_weld_safe':
      if(rig.PAYLOAD==='iron'||rig.PAYLOAD==='thermite') q.displaced=true;
      break;
    case 'vacuum_pressure_bet':if(blast) fail(d,q);break;
  }
}

export function useExpanded(d:DungeonLab,q:EventSite):boolean|undefined {
  const {player:p,wands}=d.wizard,e=d.run.expedition;
  switch(q.id){
    case 'blast_furnace_sluice':
      q.powered=120;
      d.sim.brush(q.x-4,q.y-5,1,M.FIRE);return true;
    case 'vacuum_pressure_bet':
      if(!q.progress) q.progress=1;
      return true;
    case 'thermal_overclock_bench':
      if(!wands.slots[wands.selected].rig) {
        announce(d,line('先切换至模块法杖','Equip a modular wand'));return true;
      }
      e.overclock=wands.selected;finish(d,q,line('超频 +20%','Overclock +20%'));return true;
    case 'alchemist_blood_distiller':
      if(p.hp<=25) return false;
      p.hp-=25;d.run.ascension.charge+=4;d.run.ascension.earned+=4;
      finish(d,q,line('蒸馏精粹 +4','Essence +4'));return true;
  }
}

export function solveExpanded(d:DungeonLab,q:EventSite) {
  const s=d.sim,w=s.world,p=d.wizard.player;
  const {x,y}=q, near=Math.hypot(x-p.x-3,y-p.y-9)<16;
  const kick=near && p.kicking && !q.kicked;
  q.kicked=near && p.kicking;
  const at=(a:number,b:number)=>(y-b)*w.width+x+a;
  const mat=(a:number,b:number)=>w.mat[at(a,b)];
  let cold=false,hot=false,steam=0,oil=0,cover=0,load=0,acid=0,main=false,feed=false,water=false;
  for(let i=-7;i<=7;i++) for(let j=2;j<=11;j++){
    const k=at(i,j),m=w.mat[k];
    if(m===M.STEAM) steam++;
    if(m===M.SMOKE || m===M.STEAM) cover++;
    if(m===M.WATER) water=true;
    if(m===M.OIL && j>=6 && i<0) oil++;
    if(m===M.ACID) {if(i>=2) main=true;else if(i<-1) acid++;}
    if(m===M.FIRE || w.temp[k]>205 || w.flags[k]&M.BURNING) hot=true;
    if(m===M.CRYO_GEL || m===M.ICE || w.temp[k]<-10) cold=true;
    if((m===M.IRON && (j>2||Math.abs(i)>4)) || m===M.THERMITE) feed=true;
    if(j<8 && (m===M.ROCK || m===M.IRON || M.phase[m]===M.LIQUID)) load++;
  }
  switch(q.id) {
    case 'steam_turbine_cache':
      if(water && hot) s.brush(x,y-7,1,M.STEAM);
      if(steam) q.progress+=Math.min(4,steam);
      if(q.progress>=44) give(d,q,'twin');
      break;
    case 'siphon_oil_cistern':
      if(hot) q.damaged=true;
      if(mat(0,6)!==M.GLASS||mat(0,7)!==M.GLASS||mat(0,8)!==M.GLASS||q.damaged) q.displaced=true;
      if(!q.displaced) return;
      if(oil) {
        for(let j=9;j>=6;j--) for(let i=-7;i<0;i++) if(mat(i,j)===M.OIL){
          w.set(x+i,y-j,M.AIR,true);w.set(x+1+q.progress%7,y-2-Math.floor(q.progress/7),M.OIL,true);
          q.progress++;s.dirty.touch(x,y-4);return;
        }
      }
      d.run.gold+=q.damaged?20:40;finish(d,q,q.damaged?'+20g':'+40g');break;
    case 'cryo_seal_vault':
      if(!q.quenched) {
        if(hot) q.progress++;
        else if(q.progress>=15 && (water||cold)) q.quenched=true;
      }else if(kick){clear(d,q,-2,2,2,10);give(d,q,'rail');}
      break;
    case 'prism_beam_lock':
      if(kick) align(q,p.x+3<x);
      if(q.progress===3) give(d,q,'prism');
      break;
    case 'smoke_sensor_trap':
      if(cover>=4) give(d,q,'flux');
      else if(Math.abs(x-p.x-3)<6 && near) {p.hurt(10,'激光');fail(d,q);}
      break;
    case 'counterweight_bridge':
      if(load+q.progress<9) return;
      clear(d,q,9,11,2,10);
      for(let a=2;a<=13;a++) w.set(x+a,y-2,M.METAL,true);
      give(d,q,'vent');break;
    case 'fragile_stalactite_nest':
      if(cold) {
        q.quenched=true;
        for(let a=-7;a<=7;a++) w.set(x+a,y-3,M.ICE,true);
        give(d,q,'prism');
      }else if(mat(0,12)!==M.ROCK) fail(d,q);
      break;
    case 'blast_furnace_sluice':
      if(!q.powered) return;
      q.powered--;s.airflow.impulse(x-6,y-4,10,2);
      if(hot) q.progress++;
      if(q.progress>=16) {
        clear(d,q,5,8,2,7);d.run.gold+=60;finish(d,q,'+60g');
      }
      break;
    case 'eddy_brake_pendulum':
      if(q.powered){q.powered--;q.progress++;}
      if(q.progress>=60) give(d,q,'magnet');
      else if(near && Math.abs(x-p.x-3-7*Math.sin(d.run.activeTicks/7))<4) p.hurt(5,'铁摆');
      break;
    case 'thermite_weld_safe':
      if(feed) q.displaced=true;
      if(hot && q.displaced) {s.brush(x,y-2,2,M.MOLTEN_SOLDER);give(d,q,'twin');}
      break;
    case 'acid_etch_circuit':
      if(main||acid>8||mat(5,3)!==M.COPPER) return fail(d,q);
      if(acid && ++q.progress>=3) {
        clear(d,q,-5,-3,2,4);q.state='shop';q.sold=0;
        announce(d,line('蚀刻完成 · 自选补给','Etched · select supplies'));
      }
      break;
    case 'vacuum_pressure_bet':
      if(!q.progress) return;
      if(!near || mat(-11,8)!==M.GLASS) return fail(d,q);
      s.atmosphere.seedChamber(x-10,y-16,21,16,.04);
      if(q.progress%60===0) p.hurt(3,'缺氧');
      if(q.progress++>=480){
        p.heal(p.maxHp);prize(d,q,'twin');give(d,q,'vent');
        s.atmosphere.seedChamber(x-10,y-16,21,16,1);
      }
      break;
  }
}
