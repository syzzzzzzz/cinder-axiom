import type { WandSlot } from '../WandCatalog';
import type { Enemy } from '../EnemyBody';
import type { SimulationEngine } from '../../core/SimulationEngine';
import { BRINE, WATER } from '../../core/materials';
import { type Rig, SLOTS } from '../ModularWeapons';
import type { KillKind } from '../../telemetry/TelemetryClient';
import { legendary } from './AbyssParts';
import { diary, signal } from './Campaign';

// Tag a target at the instant it was actually hit, not by inspecting the currently selected weapon on death.
type Tagged = { slideAt?: number; programLethal?: boolean };
export function markSlide(target:object) {
  if ('tick' in target && typeof target.tick === 'number') (target as Tagged).slideAt=target.tick;
}
export function markProgram(target:{dead?:boolean}) {
  if (target.dead) (target as Tagged).programLethal=true;
}
export function noteProgramLoot(slot:WandSlot & { lootProgram?:boolean }) {
  if (slot.program) slot.lootProgram=true;
}
export const earnedProgram=(slot:WandSlot & { lootProgram?:boolean })=>!!slot.lootProgram;
export function countDeath(sim:SimulationEngine,e:Enemy & Tagged,kind:KillKind,cause:string) {
  const data=diary(sim);
  if (!data) return;
  const {state:s,tracker:t}=data, source=e.fatalSource;
  const crush=/坍塌|落石|刚体砸击|压碎/.test(source);
  const column=crush || source==='环境断链' ? 'crush' : /放电|感电|电弧|短路|涡流/.test(source) || cause==='arc'
    ? 'arc' : cause==='acid' ? 'acid' : cause==='brittle' || /急冷|热冲击|震碎/.test(source) ? 'cold'
      : /引爆|爆燃|回燃|气爆|火焰|燃烧|蒸汽/.test(source) ? 'blast' : 'direct';
  s.kills[column]++;
  if (e.env || kind==='physicalChain') {
    s.physical++;
    if (crush) t.record({kind:'crush'});
    t.record({ kind:'victim', enemy:e.kind, cause:source });
  }
  if (e.secondaryTrait && e.elite) t.record({kind:'elite'});
  if (e.programLethal) t.record({kind:'program'});
  if (source==='下砸') t.record({kind:'slam'});
  if (e.slideAt!==undefined && (source==='踢击' && e.slideAt===e.tick ||
      e.env && e.tick-e.slideAt<=24 && e.lastPlayerHitTick===e.slideAt)) t.record({kind:'slide'});
}
export function rigChanged(owner:object, previous:Rig, next:Rig) {
  let value=0;
  for (let i=0;i<SLOTS.length;i++) {
    const slot=SLOTS[i], item=next[slot];
    if (!item || item===previous[slot]) continue;
    value |= 1<<i;
    if (legendary(item)) signal(owner,{kind:'legendary'});
  }
  if (value) signal(owner,{kind:'slot',value});
}

// Require real hydrogen produced on an electrolyzed brine cell and a nearby underwater ignition flash.
const clouds = new WeakMap<SimulationEngine,{ tick:number; x:number; y:number }[]>();
export function noteElectrolysis(s:SimulationEngine, x:number, y:number) {
  if (!diary(s)) return;
  const list=clouds.get(s) ?? [];
  list.push({tick:s.ticks,x,y});
  if (list.length>32) list.shift();
  clouds.set(s,list);
}
export function noteHydrogenFlash(s:SimulationEngine,x:number,y:number) {
  const list=clouds.get(s);
  if (!list?.some(a=>s.ticks>=a.tick && s.ticks-a.tick<90 && Math.hypot(a.x-x,a.y-y)<=6)) return;
  const w=s.world;
  let wet=0;
  for (let j=y-2;j<=y+2;j++) for (let i=x-2;i<=x+2;i++) {
    if (i<0 || i>=w.width || j<0 || j>=w.height) continue;
    const m=w.mat[j*w.width+i];
    if (m===BRINE || m===WATER) wet++;
  }
  if (wet>=5) signal(s,{kind:'hydrogen'});
}
