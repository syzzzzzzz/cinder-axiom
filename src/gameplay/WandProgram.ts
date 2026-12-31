import { markProgram } from './meta/CombatWitness';
import { AIR, GAS, phase } from '../core/materials';
import type { SimulationEngine } from '../core/SimulationEngine';
import { group, targetAt, type Targets } from './SpellContact';
import { castFieldSpell, FIELD_LABELS, type FieldCard, type FieldResult } from './WandFieldSpells';
import { AFFIX_NAMES, affixDamage, affixImpact, type WandAffix } from './WandAffixes';
import { creditInteraction } from '../progression/DiscoverySignals';
import { releaseCombatFlux } from './CombatInduction';
import { spells } from './WandCatalog';

export const PROGRAM_LABELS={
  ON_HIT:'命中',ON_TIMER:'定时',SPARK_BOLT:'火花弹',FIREBALL:'火球',
  MULTI:'三重',REVERSE:'反极',...FIELD_LABELS,
};
export type ProgramCard=keyof typeof PROGRAM_LABELS;
export const PROGRAM_CARDS=Object.keys(PROGRAM_LABELS) as ProgramCard[];
export const MAX_ACTIONS=16,MAX_PENDING=256,MAX_DEPTH=2,TIMER_TICKS=12;
type Mode='ON_HIT'|'ON_TIMER';
type Carrier='SPARK_BOLT'|'FIREBALL';
type Trigger={mode:Mode;slot:number};
type Action={card:FieldCard;slot:number;childSeq:number;polarity:number;depth:number};
type Plan={actions:Action[];carrier:Carrier;triggers:Trigger[];cost:number};
const cost:Record<FieldCard,number>={MAGNET_PIN:6,FLUX_PULSE:11,ELECTRODE_PAIR:12,RAIL_IMPULSE:9,
  EMBER_SEED:6,BRINE_ORB:4,MERCURY_ORB:7,GALVANIC_DUST:6};

function compile(cards:readonly string[]):Plan|string{
  if(cards.length<4||cards.length>6)return '需要 4–6 格';
  const [mode,carrier]=cards;
  if(mode!=='ON_HIT'&&mode!=='ON_TIMER')return '首格需要触发器';
  if(carrier!=='SPARK_BOLT'&&carrier!=='FIREBALL')return '第二格需要载体';
  const plan:Plan={actions:[],carrier,triggers:[{mode,slot:0}],cost:spells[carrier][0]+2};
  let polarity=1,n=1,waiting=true;
  for(let slot=2;slot<cards.length;slot++){
    const id=cards[slot];
    if(id==='ON_HIT'||id==='ON_TIMER'){
      if(plan.triggers.length>=MAX_DEPTH)return '最多两层触发';
      plan.triggers.push({mode:id,slot});plan.cost+=spells[carrier][0]+2;waiting=true;
    }else if(id==='MULTI'||id==='REVERSE'){
      if(id==='MULTI')n*=3;
      else polarity*=-1;
      plan.cost+=2;waiting=true;
    }else{
      if(!Object.hasOwn(FIELD_LABELS,id))return '此格需要场法术';
      const card=id as FieldCard;
      for(let childSeq=0;childSeq<n;childSeq++){
        plan.actions.push({card,slot,childSeq,polarity,depth:plan.triggers.length});
        plan.cost+=cost[card];
      }
      n=1;waiting=false;
    }
    if(plan.actions.length+plan.triggers.length>MAX_ACTIONS)return '超出 16 动作预算';
  }
  return waiting?'末尾需要载荷':plan;
}
export function previewProgram(cards:readonly string[]){
  const p=compile(cards);
  return typeof p==='string'?{ok:false,cost:0,actions:0,reason:p}
    :{ok:true,cost:p.cost,actions:p.actions.length+p.triggers.length,reason:''};
}
export const QUICK_PROGRAMS = {
  arc: ['ON_HIT', 'SPARK_BOLT', 'BRINE_ORB', 'ELECTRODE_PAIR'],
  ember: ['ON_TIMER', 'FIREBALL', 'MULTI', 'EMBER_SEED'],
} as const satisfies Record<string, readonly ProgramCard[]>;

export interface ProgramFlight{
  lootProgram?:boolean;affix?:WandAffix;cards:readonly ProgramCard[];castSeq:number;depth:number;x:number;y:number;
  vx:number;vy:number;age:number;dist:number;held:boolean;
}
type Flight=ProgramFlight & {plan:Plan};
type Scheduled=Action & {tick:number;castSeq:number;x:number;y:number;vx:number;vy:number};
const order=(a:Scheduled,b:Scheduled)=>a.tick-b.tick||a.castSeq-b.castSeq||a.slot-b.slot||a.childSeq-b.childSeq;
export class WandPrograms{
  private flights:Flight[]=[];
  private readonly due:Scheduled[]=[];
  tick=0;
  sequence=0;
  lastField?:FieldResult;
  damage = 1;
  bonus = false;
  onAction?:(event:Readonly<Scheduled>,result:FieldResult)=>void;
  get active():readonly ProgramFlight[]{return this.flights;}
  get pending(){
    let n=0;
    for(const f of this.flights){
      n+=f.plan.triggers.length-f.depth+1;
      for(const a of f.plan.actions)if(a.depth>=f.depth)n++;
    }
    return n+this.due.length;
  }
  clear(){this.flights.length=this.due.length=this.tick=this.sequence=0;this.lastField=undefined;}
  launch(cards:readonly ProgramCard[],x:number,y:number,angle:number,affix?:WandAffix,lootProgram=false){
    const plan=compile(cards);
    if(typeof plan==='string'||this.pending+plan.triggers.length+plan.actions.length>MAX_PENDING)return false;
    if(!Number.isFinite(x+y+angle))return false;
    if (this.bonus && this.pending + 2 * (plan.triggers.length + plan.actions.length) > MAX_PENDING) return false;
    const speed=spells[plan.carrier][2];
    if (this.bonus) this.flights.push({affix,lootProgram,cards:cards.slice(),plan,castSeq:++this.sequence,depth:1,x,y,
      vx:Math.cos(angle+.06)*speed,vy:Math.sin(angle+.06)*speed,age:0,dist:0,held:false});
    this.flights.push({affix,lootProgram,cards:cards.slice(),plan,castSeq:++this.sequence,depth:1,x,y,
      vx:Math.cos(angle)*speed,vy:Math.sin(angle)*speed,age:0,dist:0,held:false});
    return true;
  }
  private advance(s:SimulationEngine,f:Flight,targets?:Targets){
    const {world:w}=s,mode=f.plan.triggers[f.depth-1].mode;
    const speed=Math.hypot(f.vx,f.vy),n=Math.ceil(2*speed),v=spells[f.plan.carrier];
    f.age++;
    for(let j=0;!f.held&&j<n;j++){
      const nx=f.x+f.vx/n,ny=f.y+f.vy/n;
      if(nx<0||ny<0||nx>=w.width||ny>=w.height)return false;
      const x=Math.floor(nx),y=Math.floor(ny),m=w.mat[y*w.width+x],hit=targetAt(targets,x,y);
      if(hit||m!==AIR&&phase[m]!==GAS){
        creditInteraction(w, x, y);
        // Resolve the carrier's affix once on contact, not per child or every held timer tick.
        if (hit) {
          const damage = this.damage * v[1] * .64 * affixDamage(f.affix, hit), carrier = f.plan.carrier;
          if (hit.hitAt) hit.hitAt(x, y, damage, carrier, carrier, f.vx, f.vy);
          else hit.hurt(damage, carrier, carrier);
          if (f.lootProgram && hit.dead) markProgram(hit);
          if (hit.dead && f.affix === 'FLUX_WAKE') releaseCombatFlux(s, x, y, group(targets), hit);
        }
        affixImpact(s, f.affix, hit, x, y, Math.floor(f.x), Math.floor(f.y));
        if(f.plan.carrier==='FIREBALL')s.thermal.depositEnergy(x,y,120);
        f.held=true;
        break;
      }
      f.x=nx;f.y=ny;f.dist+=speed/n;
    }
    if(mode==='ON_TIMER'?f.age<TIMER_TICKS:!f.held){
      if(!f.held)f.vy+=v[3];
      return f.dist<v[4]&&f.age<120;
    }
    for(const a of f.plan.actions)if(a.depth===f.depth){
      this.due.push({...a,tick:this.tick,castSeq:f.castSeq,x:f.x,y:f.y,vx:f.vx,vy:f.vy});
    }
    if(f.depth>=f.plan.triggers.length)return false;
    f.depth++;f.dist=f.age=0;
    if(f.held){f.vx*=-1;f.vy*=-1;f.held=false;}
    return true;
  }
  step(s:SimulationEngine,targets?:Targets){
    this.tick++;
    if(!this.flights.length)return;
    let live=0;
    for(const f of this.flights)if(this.advance(s,f,targets))this.flights[live++]=f;
    this.flights.length=live;
    if(!this.due.length)return;
    const audience=group(targets);
    this.due.sort(order);
    let salineCast = -1, salineSlot = -1;
    for(const a of this.due){
      const angle=Math.atan2(a.vy,a.vx)+(a.childSeq%3===0?0:a.childSeq%3===1?-.4:.4);
      const salinePair = a.card === 'ELECTRODE_PAIR' && salineCast === a.castSeq && salineSlot === a.slot - 1;
      const result = castFieldSpell(s, a.card, a.x, a.y, angle, a.polarity, audience, salinePair, a.childSeq);
      if (a.card === 'BRINE_ORB' && result.placed) {
        salineCast = a.castSeq; salineSlot = a.slot;
      }
      this.lastField=result;
      this.onAction?.(a,result);
    }
    this.due.length=0;
  }
  exportState(){
    return {tick:this.tick,sequence:this.sequence,
      flights:this.flights.map(({plan,...f})=>({...f,cards:f.cards.slice()}))};
  }
  importState(data:ReturnType<WandPrograms['exportState']>){
    const valid=(v:number)=>Number.isSafeInteger(v)&&v>=0;
    if(!valid(data.tick)||!valid(data.sequence)||data.flights.length>MAX_PENDING)throw Error('program clock');
    let prev=0,pending=0;
    const flights=data.flights.map(f=>{
      const plan=compile(f.cards);
      if(typeof plan==='string'||!valid(f.castSeq)||f.castSeq<=prev||f.castSeq>data.sequence||
        !valid(f.depth)||!f.depth||f.depth>plan.triggers.length||!valid(f.age)||f.age>=120||
        ![f.x,f.y,f.vx,f.vy,f.dist].every(Number.isFinite)||f.dist<0||Math.hypot(f.vx,f.vy)>12||
        f.affix !== undefined && (typeof f.affix !== 'string' || !Object.hasOwn(AFFIX_NAMES, f.affix)) ||
        (f.lootProgram!==undefined&&typeof f.lootProgram!=='boolean') ||
        typeof f.held!=='boolean')throw Error('program flight');
      prev=f.castSeq;
      pending+=plan.triggers.length-f.depth+1+plan.actions.filter(a=>a.depth>=f.depth).length;
      return {...f,cards:f.cards.slice(),plan};
    });
    if(pending>MAX_PENDING)throw Error('program queue');
    this.clear();this.tick=data.tick;this.sequence=data.sequence;this.flights=flights;
  }
}
