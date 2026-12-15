import { upgradeChassis } from '../DungeonRigging';
import * as M from '../../core/materials';
import type { DungeonLab } from '../DungeonLab';
import type { Rig } from '../ModularWeapons';
import { hash } from '../RewardDealer';
import { investigate } from '../../lore/ClueChainBonuses';
import { investigation } from '../../lore/Investigation';
import { chains } from '../../lore/ClueChainRegistry';
import { storyHint,storyName } from '../../i18n/MultiAct';
import { line } from '../../i18n/Expedition';
import { announce } from '../Expedition';
import { worldLabel } from '../../ui/WorldLettering';
import { alcove } from './EventRooms';
import { prize } from './EventRewards';
import { due,stories,type Story,type StorySite } from './MultiActChains';

export function seedChains(d:DungeonLab) {
  const t=d.tower,r=d.run,e=r.expedition;
  if(!t) return;
  const excluded=[...e.events,...t.enemies,...t.chests,t.spawn,t.exit,...(t.entities??[])];
  const path=t.grammar?.route?.map(q=>({x:q.x*16+8,y:q.y*16+8}))??[];
  const pads=t.rooms.flatMap(q=>[.24,.76,.5].map(v=>({x:q.x+q.width*v,y:q.y+q.height-15})));
  for(const a of e.chains) {
    if(!due(a,r.floor)) continue;
    const targets=[...path.slice(path.length/3),...pads,...path,...t.enemies];
    const pt=alcove(d,targets,excluded,14,28) ?? alcove(d,targets,excluded,11,17) ??
      alcove(d,[t.spawn,t.exit],excluded,9,16);
    if(!pt) continue;
    const {x,y}=pt;
    e.storySites.push({...pt,id:a.id,live:true,charge:0,hazard:0,direction:1});
    excluded.push(pt);
    const w=d.sim.world;
    if(a.act===1 && a.id===stories[2]) for(let i=-7;i<=7;i++) w.set(x+i,y-1,M.CERAMIC,true);
    if(a.act===1) {
      if(a.id===stories[0]){
        for(let i=-3;i<=3;i++) for(let j=2;j<=5;j++) w.set(x+i,y-j,M.ROCK,true);
        w.set(x,y-2,M.COPPER,true);
      }else if(a.id===stories[1]){
        w.set(x,y-2,M.METAL,true);w.temp[(y-2)*w.width+x]=300;
      }else for(const side of [-5,5]) for(let j=2;j<=5;j++) w.set(x+side,y-j,side<0?M.IRON:M.COPPER,true);
    }
  }
}
const story=(d:DungeonLab,q:StorySite)=>d.run.expedition.chains.find(a=>a.id===q.id)!;
export function nearestChain(d:DungeonLab) {
  const p=d.wizard.player;
  return d.run.expedition.storySites?.find(q=>q.live && Math.hypot(q.x-p.x-3,q.y-p.y-9)<20);
}
export const chainPrompt=(d:DungeonLab,q:StorySite)=>storyHint(story(d,q));

function advance(d:DungeonLab,q:StorySite,label:string,end=false) {
  const a=story(d,q);
  a.lastFloor=d.run.floor;
  a.act=end?4:a.act+1;
  q.live=false;d.onAudioCue?.('chest',q.x,q.y);
  announce(d,storyName(a)+' · '+label);
}
function salvage(d:DungeonLab,q:StorySite,n:number) {
  d.run.gold+=n;advance(d,q,'+'+n+'g');
}
function ambush(d:DungeonLab,q:StorySite,a:Story) {
  if(q.hazard) return;
  for(const dx of [-6,10,-21]) {
    if(!d.enemies.spawnOne(d.sim,a.act===3?'MASON_GOLEM':'ARC_DRONE',q.x+dx,q.y-16,a.act===3)) continue;
    d.enemies.targets.at(-1)!.vendetta=true;q.hazard=1;
    announce(d,storyHint(a));return;
  }
}
function arcs(d:DungeonLab,q:StorySite) {
  for(const i of [-12,-6,0,6,12]) d.sim.brush(q.x+i,q.y-14,1,M.SPARK);
}
export function useChain(d:DungeonLab,q:StorySite) {
  if(!q.live) return false;
  const a=story(d,q),e=d.run.expedition;
  if(a.id===stories[0]){
    if(a.act===2 && a.frequency) {
      if(d.wizard.player.x+3<q.x) {
        prize(d,q,'flux');a.reward='flux';advance(d,q,line('实验线圈 · 断联','Coil · signal lost'),true);
      }else{
        a.stored=a.frequency*2;advance(d,q,line('避难所已供电','Shelter powered'));
      }
    }else if(a.act===3 && a.stored===a.frequency*2 && a.stored>0){
      prize(d,q,'superrail');a.reward='superrail';a.ally=true;
      const counts=investigation(d.run).counts,b=d.run.biomeId;
      if(!d.run.isSandboxed && !d.run.debugAssisted){
        const chain=chains[b].find(c=>(counts[c.id]??0)<4);
        for(let j=0;chain && j<4 && (counts[chain.id]??0)<4;j++) investigate(counts,b,'plaque');
      }
      advance(d,q,line('测绘师获救 · 超导磁轨','Surveyor safe · Superrail'));
    }else announce(d,storyHint(a));
  }else if(a.id===stories[1]){
    if(a.act===1){
      prize(d,q,'thermite');a.hostile=true;
      advance(d,q,line('原型到手 · 学徒逃离','Prototype taken · fugitive'));
    }else if(a.hostile) ambush(d,q,a);
    else if(a.act===2){
      e.halfPrice=d.run.floor;prize(d,q,'superrail');upgradeChassis(d);
      advance(d,q,line('工坊升阶 · 本层商店半价','Upgraded · half price'));
    }else{
      e.cores|=1;a.reward='stable';advance(d,q,line('热力稳定核','Heat stabilizer'));
    }
  }else if(a.act===1) announce(d,storyHint(a));
  else if(a.act===2){
    if(!a.power) salvage(d,q,18);
    else {
      arcs(d,q);prize(d,q,'flux');a.stored=1;e.cores|=8;
      advance(d,q,line('强化场模','Boosted flux'));
    }
  }else if(a.power && a.stored) {
    e.cores|=4;a.reward='zero';advance(d,q,line('零热耗核心','Zero heat'));
  }else if(!q.hazard){
    q.hazard=1;q.direction=d.wizard.player.x+3<=q.x?1:-1;
    announce(d,storyHint(a));
  }
  return true;
}
export function hitChain(d:DungeonLab,x:number,y:number,rig:Rig,blast:number,slam:number) {
  for(const q of d.run.expedition.storySites??[]){
    if(!q.live || Math.hypot(x-q.x,y-q.y+4)>Math.max(11,blast,slam)) continue;
    const a=story(d,q);
    if(a.act!==1) continue;
    if(a.id===stories[0]){
      if(rig.FIELD_MOD==='galvanic'||rig.FIELD_MOD==='electrode') q.charge=60;
      if(blast||slam||rig.CHASSIS==='drill') for(let i=-3;i<=3;i++) for(let j=2;j<=5;j++){
        const w=d.sim.world;
        if(w.mat[(q.y-j)*w.width+q.x+i]===M.ROCK) w.set(q.x+i,q.y-j,M.AIR,true);
      }
    }
    if(a.id===stories[2] && (slam||blast)) {a.hostile=true;salvage(d,q,36);}
  }
}

export function stepChains(d:DungeonLab) {
  const p=d.wizard.player,w=d.sim.world,e=d.run.expedition;
  for(const q of e.storySites??[]) {
    if(!q.live) continue;
    const a=story(d,q),dx=p.x+3-q.x,dy=p.y+8-q.y;
    if(a.act===1) {
      let rock=false,wet=false,arc=false,bridge=0;
      for(let i=-5;i<=5;i++) for(let j=2;j<=7;j++){
        const k=(q.y-j)*w.width+q.x+i,m=w.mat[k];
        if(m===M.ROCK) rock=true;
        if(m===M.WATER||m===M.CRYO_GEL||m===M.ICE) wet=true;
        if(m===M.SPARK||w.flags[k]&M.ELECTRIC) arc=true;
        if(m===M.BRINE && Math.abs(i)<5 && j<=4) bridge|=1<<(i+4);
      }
      if(a.id===stories[0]&&!rock&&(arc||q.charge>0)) {
        a.frequency=220+hash(d.run.seed+'|beacon')%440;
        advance(d,q,a.frequency+' Hz · D3');
      }else if(a.id===stories[1]&&wet){
        a.ally=true;advance(d,q,line('学徒获救 · D3','Apprentice safe · D3'));
      }else if(a.id===stories[2]&&bridge===511){
        a.power=true;advance(d,q,line('中继已供电 · D3','Relay online · D3'));
      }
      if(q.charge>0) q.charge--;
    }else if(a.id===stories[1]&&a.hostile){
      if(!q.hazard && Math.hypot(dx,dy)<38) ambush(d,q,a);
      if(q.hazard && !d.enemies.targets.some(m=>m.vendetta)){
        if(a.act===2) salvage(d,q,65);
        else {e.cores|=2;a.reward='cursed';prize(d,q,'twin');advance(d,q,line('诅咒双腔','Cursed twin'));}
      }
    }else if(q.hazard && a.id===stories[2]){
      if(++q.hazard%36<13){
        if(q.hazard%36===1) arcs(d,q);
        if(Math.abs(dx)<12 && Math.abs(dy)<20) p.hurt(9,'电磁障碍');
      }
      if(dx*q.direction>16 && Math.abs(dy)<24) {a.reward='salvage';salvage(d,q,115);}
    }
  }
}
export function drawChains(d:DungeonLab,c:CanvasRenderingContext2D) {
  const near=nearestChain(d);
  for(const q of d.run.expedition.storySites??[]) {
    if(!q.live) continue;
    const a=story(d,q);
    c.save();c.translate(q.x,q.y-10);
    c.strokeStyle=c.fillStyle=a.hostile?'#ff8a64':a.ally||a.power?'#65ede0':'#ffd777';
    c.beginPath();c.moveTo(-7,6);c.lineTo(0,-6);c.lineTo(7,6);c.closePath();c.stroke();
    for(let i=0;i<a.act;i++) c.fillRect(3*i-4,2,2,2);
    c.fillRect(-1,-8+Math.sin(d.run.activeTicks/13)*2,2,3);c.restore();
    if(Math.abs(q.x-d.wizard.player.x)<100)
      worldLabel(c,near===q?storyHint(a):storyName(a)+' · '+a.act,q.x,q.y-21,'trait','#fed489');
  }
}
