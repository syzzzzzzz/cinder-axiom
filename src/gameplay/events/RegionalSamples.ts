import * as M from '../../core/materials';
import { line, eventText } from '../../i18n/Expedition';
import type { DungeonLab } from '../DungeonLab';
import { announce } from '../Expedition';
import type { EventSite, FieldId } from './RandomEventRegistry';
import type { Rig } from '../ModularWeapons';
import { finish } from './EventRewards';

type Point={x:number;y:number};
const dist=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);
const near=(d:DungeonLab,q:EventSite)=>dist({x:d.wizard.player.x+3,y:d.wizard.player.y+9},q)<19;
export const assays:FieldId[]=['silt_press','condensate_sampler','crystal_resonator','quench_sampler',
  'vent_kite','cinder_sieve'];
const source=(d:DungeonLab)=>d.run?.expedition?.events?.find(q=>q.id==='gallery_key'&&q.field?.lock);
const same=(a:Point|undefined,b:Point|undefined)=>!!a&&!!b&&a.x===b.x&&a.y===b.y;
export function regionalCacheLocked(d:DungeonLab,chest:Point|undefined){
  const q=source(d),f=q?.field;
  return !!f&&same(f.lock,chest)&&f.key!=='carried'&&f.key!=='spent';
}
const direction=(p:Point,q:Point)=>Math.abs(q.x-p.x)>Math.abs(q.y-p.y)?
  (q.x>p.x?line('东侧','east'):line('西侧','west')):(q.y>p.y?line('下层','below'):line('上层','above'));
export function regionalCacheHint(d:DungeonLab){
  const q=source(d);
  return q?line('封箱缺钥匙 · 去','Cache locked · search ')+direction(d.wizard.player,q)+
    line('回廊找铜色钥匙架',' for the brass rack'):'';
}
export function claimRegionalCache(d:DungeonLab,chest:Point|undefined){
  const q=source(d),f=q?.field;
  if(f?.key!=='carried'||!same(f.lock,chest))return false;
  f.key='spent';
  const lock=f.lock!;d.gear.treasure(lock.x,lock.y);
  announce(d,line('换班箱开启 · 取回失物','Shift cache open · gear recovered'));return true;
}
export function surveyPrompt(d:DungeonLab,q:EventSite){
  if(q.id==='gallery_key'){
    const f=q.field!;
    if(f.key==='loose')return line('拾起换班钥匙','Take the shift key');
    return q.progress?line('踢松铜扣，或用磁力拉开','Kick the catch or pull it magnetically'):eventText(q.id,true);
  }
  return q.powered?line('收取样本 · 获得补给金','Collect sample · salvage pay'):eventText(q.id,true);
}
export function useSurvey(d:DungeonLab,q:EventSite){
  if(!near(d,q)||q.state!=='active')return false;
  if(q.id==='gallery_key'){
    const f=q.field!;
    if(f.key==='loose'){
      f.key='carried';
      finish(d,q,line('取得钥匙 · 锁箱在','Key taken · cache ')+direction(q,f.lock!));return true;
    }
    if(q.progress&&d.wizard.player.triggerKick(d.sim))hitSurvey(d,q,{},1);
    q.progress=1;announce(d,surveyPrompt(d,q));return true;
  }
  if(q.powered){d.run.addLoot(6+d.run.floor*2,0,0);finish(d,q,line('样本已装箱','Sample crated'));return true;}
  if(q.displaced&&q.id==='crystal_resonator')d.wizard.player.triggerKick(d.sim);
  if(q.displaced&&q.id==='vent_kite'){
    const side=Math.sign(q.x-d.wizard.player.x-3);
    if(side)d.sim.airflow.wake(q.x,q.y-7,side*1.1,0);
  }
  q.displaced=true;
  announce(d,surveyPrompt(d,q));return true;
}
export function hitSurvey(d:DungeonLab,q:EventSite,rig:Rig,slam:number){
  if(q.id==='gallery_key'&&q.progress&&q.field?.key==='latched'&&(rig.FIELD_MOD==='magnet'||slam)){
    q.field.key='loose';d.onAudioCue?.('heavy',q.x,q.y);
  }
}
function sample(d:DungeonLab,q:EventSite){
  const w=d.sim.world,by:number[]=[];
  let hot=false,cold=false;
  for(let dy=2;dy<=10;dy++)for(let dx=-6;dx<=6;dx++){
    const k=(q.y-dy)*w.width+q.x+dx,m=w.mat[k];
    if(m===M.FIRE||m!==M.AIR&&w.temp[k]>=130)hot=true;
    if(m===M.CRYO_GEL||m===M.COLD_NITROGEN||m===M.ICE)cold=true;
    if(m!==M.AIR && by[m]===undefined)by[m]=k;
  }
  const water=by[M.WATER]??by[M.BRINE];
  const take=(k:number|undefined)=>{
    if(k===undefined)return false;
    const x=k%w.width,y=Math.floor(k/w.width);w.set(x,y,M.AIR,true);d.sim.dirty.touch(x,y);return true;
  };
  if(q.id==='silt_press')return take(by[M.SAND]??by[M.MUD]);
  if(q.id==='cinder_sieve')return take(by[M.ASH]??by[M.CHARCOAL]);
  if(q.id==='condensate_sampler'){
    if(!q.progress){if(take(by[M.STEAM]))q.progress=1;return false;}
    return take(water);
  }
  if(q.id==='quench_sampler'){
    if(!q.progress){if(hot)q.progress=1;return false;}
    return !hot&&(cold||take(water));
  }
  return false;
}
export function solveSurvey(d:DungeonLab,q:EventSite){
  const p=d.wizard.player,isNear=near(d,q),kick=isNear&&p.kicking&&!q.kicked;
  q.kicked=isNear&&p.kicking;
  if(q.id==='gallery_key'){if(kick)hitSurvey(d,q,{},1);return;}
  if(q.powered||!q.displaced||!isNear)return;
  if(q.id==='crystal_resonator'){
    if(kick)q.progress|=p.x+3<q.x?1:2;
    if(q.progress===3)q.powered=1;
  }else if(q.id==='vent_kite'){
    const v=d.sim.airflow.velocityX(q.x,q.y-7);
    if(v>.12)q.progress|=1;else if(v<-.12)q.progress|=2;
    if(q.progress===3)q.powered=1;
  }else if(sample(d,q))q.powered=1;
  if(q.powered)d.onAudioCue?.('chest',q.x,q.y);
}
