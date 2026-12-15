import type { Enemy } from '../EnemyBody';
import type { SimulationEngine } from '../../core/SimulationEngine';
import type { Player } from '../Player';
import * as M from '../../core/materials';
import { pixelAABBBlocked } from '../PlayerCollision';

export const natives = {
  vacuum_arc_jelly: ['真空电弧水母',10,8,43,'#59ffe0'],
  rail_anchor_golem: ['磁轨牵引傀儡',13,12,86,'#aed6ff'],
  halite_crust_crab: ['盐晶析出蟹',12,8,75,'#ffdc85'],
  jet_siphon_worm: ['泄压喷管虫',14,6,48,'#6ee7cd'],
  molten_silica_form: ['熔硅凝塑体',12,13,68,'#ffa141'],
  kiln_focus_eye: ['聚光窑眼',10,9,46,'#ff6649'],
} as const;
export type NativeKind = keyof typeof natives;
export const nativeKind = (kind:string):kind is NativeKind => Object.hasOwn(natives,kind);
export const nativeStats = Object.fromEntries(Object.entries(natives).map(([id,[,w,h,hp]])=>
  [id,[w,h,hp]])) as Record<NativeKind,[number,number,number]>;
export const nativeTones = Object.fromEntries(Object.entries(natives).map(([id,[,,,,c]])=>
  [id,['#181a29','#4e666d',c,'#fffede']])) as Record<NativeKind,[string,string,string,string]>;

function execute(e:Enemy, source:string) {
  e.hp=0; e.env=true; e.fatalSource=source;
}
export function nativeHit(e:Enemy,n:number,source:string) {
  if(e.kind==='halite_crust_crab' && e.crust) {
    if(source==='下砸') { e.crust=0; execute(e,'环境震碎'); }
    return source==='电击' ? 0 : n*.22;
  }
  if(e.glazed && (source==='踢击'||source==='下砸')) execute(e,'环境碎片');
  if(e.kind==='rail_anchor_golem' && /FLUX|涡流|磁通/.test(source)) execute(e,'环境涡流');
  return n;
}

export function nativeThink(s:SimulationEngine,p:Player,e:Enemy) {
  const w=s.world, x=Math.floor(e.x+e.width/2), y=Math.floor(e.y+e.height/2), i=y*w.width+x;
  const dx=p.x+3-x,dy=p.y+6-y,dist=Math.hypot(dx,dy);
  const feet=(Math.floor(e.y+e.height))*w.width+x;
  const cells=[i,i-4,i+4,feet,feet-w.width,feet-2*w.width,i-3*w.width];
  const has=(m:number)=>cells.some(j=>w.mat[j]===m);
  const dir=Math.sign(dx)||1, wet=has(M.WATER), cold=has(M.CRYO_GEL)||has(M.ICE)||w.temp[i]<-35;
  e.tick++; e.flash=Math.max(0,e.flash-1);
  e.lastSide=dir;
  let speed=0;
  switch(e.kind) {
    case 'vacuum_arc_jelly':
      if (wet || s.atmosphere.oxygenAt(x,y)>.55) {
        s.chemistry.energize(i,s.ticks);
        execute(e,'环境电弧');
      } else if(dist<88 && !(e.tick%84)) {
        for(let n=0;n<dist;n+=3) s.brush(x+Math.round(n*dx/dist),y+Math.round(n*dy/dist),0,M.SPARK);
        p.hurt(6,natives[e.kind][0]);
      }
      break;
    case 'rail_anchor_golem':
      if(w.temp[feet]>165 || w.mat[feet]!==M.METAL || (w.flags[feet]&M.ELECTRIC)) {
        execute(e,'环境涡流'); break;
      }
      speed=2.6; break;
    case 'halite_crust_crab':
      if(wet || has(M.ACID)) {
        if(e.crust) execute(e,'环境腐蚀');
        e.crust=0;
      } else if(has(M.BRINE)) e.crust=Math.min(60,(e.crust??0)+1);
      speed=.37; break;
    case 'jet_siphon_worm':
      if(has(M.OIL)||cold) { e.burst=true; execute(e,'环境爆燃'); }
      else if(has(M.BRINE)) {
        speed=e.tick%90<23?3.1:.16;
        if(speed>2) s.brush(x-dir*9,y,1,M.BRINE);
      }
      break;
    case 'molten_silica_form': {
      if(wet||cold) e.glazed=true;
      const sand=cells.find(j=>w.mat[j]===M.SAND);
      if(!e.glazed && sand!==undefined && e.tick%12===0 && e.hp<(e.birthHp ?? e.hp)) {
        e.hp=Math.min(e.birthHp ?? e.hp,e.hp+5);
        w.set(sand%w.width,Math.floor(sand/w.width),M.AIR,true);
      }
      speed=e.glazed?0:.6; break;
    }
    case 'kiln_focus_eye':
      if(w.mat[i-24*w.width]!==M.GLASS || has(M.SMOKE)) {execute(e,'环境碎片');break;}
      e.beam=0;e.bend=undefined;
      if(dist>200 || dist<1) break;
      e.focus=Math.min(110,(e.focus??0)+1+Number(w.temp[i]>60));
      if(e.focus<85) break;
      for(let n=1;n<dist;n++) {
        const a=Math.round(x+dx*n/dist), b=Math.round(y+dy*n/dist+(e.bend ? (n-e.bend)*.16 : 0));
        const m=w.mat[b*w.width+a];
        if(m===M.GLASS) e.bend??=n;
        if(m===M.SMOKE || m===M.STEAM) {execute(e,'环境回燃');break;}
        if(m && m!==M.GLASS && M.phase[m]===M.SOLID) {e.focus=0;break;}
        e.beam=n;
      }
      if(!e.dead && e.focus>=110){ if(!e.bend || dist-e.bend<40) p.hurt(10,natives[e.kind][0]);
        e.focus=0; }
      e.beamAngle=Math.atan2(dy,dx);
      break;
  }
  if(e.dead) return;
  if(e.kind==='rail_anchor_golem' && w.mat[feet+dir*5]!==M.METAL) speed=0;
  if(speed && dist<220 && !pixelAABBBlocked(s,e.x+dir*speed,e.y,e.width,e.height)) e.x+=dir*speed;
  if(dist<11 && !e.glazed) p.hurt(6,natives[e.kind as NativeKind][0]);
}

export function drawNative(c:CanvasRenderingContext2D,e:Enemy,t:number,flash=false) {
  const k=e.kind as NativeKind, color=flash?'#ffffff':e.glazed?'#cdffff':natives[k][4];
  c.fillStyle=color; c.strokeStyle=color; c.lineWidth=1;
  if(k==='kiln_focus_eye' && e.beam) {
    const a=e.beamAngle??0;
    c.beginPath();c.moveTo(0,0);
    if(e.bend) c.lineTo(e.bend*Math.cos(a)*e.lastSide,e.bend*Math.sin(a));
    c.lineTo(e.beam*Math.cos(a)*e.lastSide,e.beam*Math.sin(a)+(e.bend?(e.beam-e.bend)*.16:0));c.stroke();
  }
  const wave=Math.round(Math.sin(t*.18)),blink=Math.round(Math.cos(t*.07));
  if(k==='jet_siphon_worm'||k==='vacuum_arc_jelly'){
    if(k==='vacuum_arc_jelly'){
      c.fillRect(-5,-2,10,3);c.fillRect(-3,-4,6,2);
      for(let j=-2;j<=2;j++) c.fillRect(j*2,1,1,3+Math.round(Math.sin(j+t*.13)));
    }else {
      for(let i=0;i<5;i++) c.fillRect(4-i*3,Math.round(Math.sin(i+t*.17))-2,3,5-i%2);
      c.fillRect(5,-3,2,6);
    }
  } else if(k==='kiln_focus_eye') {
    c.fillRect(-5,-2,10,4);c.fillRect(-3,-4,6,8);
    c.fillRect(-2,-6-wave,4,1);c.fillRect(-2,5+wave,4,1);
  } else if(k==='molten_silica_form'){
    c.fillRect(-5,2,10,4);c.fillRect(-4,-3,8,6);c.fillRect(-2,-6+wave,5,4);
    for(const a of [-1,1]) c.fillRect(5*a,-3+wave*a,2,5);
  } else if(k==='halite_crust_crab'){
    c.fillRect(-5,-2,10,4);
    for(const a of [-1,1]) {
      c.fillRect(5*a,-4+wave*a,2,4);c.fillRect(3*a,2,1,2);
    }
    if(e.crust){c.fillStyle=flash?'#ffffff':'#fff8da';c.fillRect(-4,-4,8,2);}
  }else{
    c.fillRect(-5,-4,10,7);c.fillRect(-3,-6,6,2);
    for(const a of [-1,1]) c.fillRect(4*a-1,3,3,2);
    c.fillRect(-6+wave,5,12,1);
  }
  c.fillStyle=flash?'#ffffff':'#251625';c.fillRect(1+blink,-2,2,2);
}
