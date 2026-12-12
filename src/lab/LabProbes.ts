import { MassLedger } from './MassLedger';
import type { SimulationEngine } from '../core/SimulationEngine';
import type { GridWorld } from '../core/GridWorld';
import type { RigidBodySystem } from '../physics/RigidBody2D';
import type { ProbePin, ProbeContext } from '../ui/VirtualProbes';
import { properties } from '../core/materials';
import { ProbeRing, pointFields, lineFields, regionFields, type ProbeKind, type ProbeContextRow } from './ProbeRing';
import { samplePoint,sampleLine,sampleRegion,crossing } from './ProbeMeasures';
export type {ProbeKind} from './ProbeRing';
const allFields=Array.from(new Set([...pointFields,...lineFields,...regionFields]));
const text=(v:unknown)=>{const s=String(v??'');return '"'+(/^[\s]*[=+@-]/.test(s)?"'":'')+s.replaceAll('"','""')+'"';};
const finite=(x:number)=>Number.isFinite(x)?x:null;
const renamed=(f:string)=>f==='oxygen'?'oxygen_pct':f==='lightSourceFrame'?'light_source_frame':f;
/** Only currently placed instruments install observation hooks; no replay/archive in the game loop. */
export class LabProbes {
  private readonly points=[1,2,3,4].map(i=>new ProbeRing('point',i));
  private readonly lines=[1,2].map(i=>new ProbeRing('line',i));
  private readonly regions=[1,2].map(i=>new ProbeRing('region',i));
  private readonly rings=[...this.points,...this.lines,...this.regions];
  private serial=0;private active=0;private pointsActive=0;private lastTick=-1;
  private world?:GridWorld;
  private readonly epoch=performance.now();
  private provider?:()=>ProbeContext|undefined;
  private context?:ProbeContextRow;
  revision=0;geometryRevision=0;
  setContextProvider(read?:()=>ProbeContext|undefined){this.provider=read;this.refreshContext();}
  refreshContext(){
    const entry=this.provider?.();this.context=entry?{preset:String(entry.preset??''),
      seed:entry.seed??'',factors:JSON.stringify(entry.factors??{})}:undefined;
  }
  get count(){return this.pointsActive;}
  get hasInstruments(){return this.active!==0;}
  get recordsCount(){let n=0;for(let i=0;i<8;i++)n+=this.rings[i].count;return n;}
  history(kind:ProbeKind,slot:number):ProbeRing{
    return (kind==='point'?this.points:kind==='line'?this.lines:this.regions)[slot-1];
  }
  private ledger?: MassLedger;
  private balanceSlot = 0;
  beginMassLedger(slot: number) {
    const r = this.history('region', slot), w = this.world;
    if (!w || !r?.active) throw new Error('place a region before measuring mass');
    this.ledger = new MassLedger(w, Math.min(r.x,r.x1), Math.min(r.y,r.y1), Math.max(r.x,r.x1), Math.max(r.y,r.y1));
    this.balanceSlot = slot;
    this.bind(w);
  }
  massBalance() {
    if (!this.ledger) throw new Error('no active mass ledger');
    if (this.world?.traceSwap !== this.exchange || this.world.traceConversion !== this.convert)
      throw new Error('mass observation interrupted');
    return this.ledger.report();
  }
  private readonly exchange=(a:number,b:number)=>{
    this.ledger?.exchange(a,b);
    const w=this.world!,x=a%w.width+.5,y=(a/w.width|0)+.5,xx=b%w.width+.5,yy=(b/w.width|0)+.5;
    for(let j=0;j<2;j++){
      const r=this.lines[j];if(!r.active)continue;
      crossing(r,x,y,xx,yy,w.mat[a],w.temp[a]+w.tempFraction[a]);
      crossing(r,xx,yy,x,y,w.mat[b],w.temp[b]+w.tempFraction[b]);
    }
  };
  private readonly particle=(x:number,y:number,bx:number,by:number,m:number,t:number)=>{
    for(let j=0;j<2;j++)if(this.lines[j].active)crossing(this.lines[j],x,y,bx,by,m,t);
  };
  private readonly process=(i:number,mask:number,energy:number)=>{
    const width=this.world!.width;
    for(let j=0;j<4;j++){
      const r=this.points[j];if(r.active&&r.x+r.y*width===i){r.status|=mask;r.joules+=energy;}
    }
  };
  private readonly convert=(i:number,from:number,to:number)=>{
    this.ledger?.convert(i,from,to);
    const w=this.world!,x=i%w.width,y=Math.floor(i/w.width);
    for(let j=0;j<2;j++){
      const r=this.regions[j];
      if(!r.active||x<Math.min(r.x,r.x1)||x>Math.max(r.x,r.x1)||y<Math.min(r.y,r.y1)||y>Math.max(r.y,r.y1))continue;
      r.conversions[from]--;r.conversions[to]++;
    }
  };
  private bind(w?:GridWorld){
    if(this.world!==w&&this.world){
      this.ledger=undefined;
      this.world.traceConversion=undefined;
      this.world.traceProcess=undefined;this.world.traceSwap=undefined;this.world.tracePacket=undefined;
    }
    this.world=w;
    if(w){
      w.traceConversion=this.regions[0].active||this.regions[1].active?this.convert:undefined;
      w.traceProcess=this.count?this.process:undefined;
      const lines=this.lines[0].active||this.lines[1].active;
      w.traceSwap=lines||this.ledger?this.exchange:undefined;
      w.tracePacket=lines?this.particle:undefined;
    }
  }
  private placeAny(k:ProbeKind,id:number,x:number,y:number,bx:number,by:number,s:SimulationEngine){
    if(!Number.isInteger(id)||id<1||id>(k==='point'?4:2))return false;
    const w=s.world,r=this.history(k,id);
    if(!r||![x,y,bx,by].every(Number.isFinite))return false;
    x=Math.floor(x);y=Math.floor(y);bx=Math.floor(bx);by=Math.floor(by);
    if(Math.min(x,bx)<0||Math.min(y,by)<0||Math.max(x,bx)>=w.width||Math.max(y,by)>=w.height)return false;
    if(k==='line'&&x===bx&&y===by)return false;
    if(this.world&&this.world!==w)this.clear();
    if(k==='region'&&id===this.balanceSlot)this.ledger=undefined;
    if(!r.active){this.active++;if(k==='point')this.pointsActive++;}
    r.active=true;r.x=x;r.y=y;r.x1=bx;r.y1=by;r.reset(++this.serial);r.previousTick=s.ticks;
    this.bind(w);this.refreshContext();this.geometryRevision++;this.revision++;return true;
  }
  placePoint(slot:number,x:number,y:number,s:SimulationEngine){return this.placeAny('point',slot,x,y,x,y,s);}
  placeLine(slot:number,x:number,y:number,bx:number,by:number,s:SimulationEngine){
    return this.placeAny('line',slot,x,y,bx,by,s);
  }
  placeRegion(slot:number,x:number,y:number,bx:number,by:number,s:SimulationEngine){
    return this.placeAny('region',slot,x,y,bx,by,s);
  }
  place(x:number,y:number,s:SimulationEngine,slot?:number){
    const id=slot??(this.points.findIndex(p=>!p.active)+1);
    return this.placePoint(id,x,y,s)?id:null;
  }
  remove(id:number){return this.removeProbe('point',id);}
  removeProbe(kind:ProbeKind,id:number){
    const r=this.history(kind,id);if(!r?.active)return false;
    if(kind==='region'&&id===this.balanceSlot)this.ledger=undefined;
    r.active=false;this.active--;if(kind==='point')this.pointsActive--;
    r.reset(++this.serial);this.bind(this.active?this.world:undefined);
    this.geometryRevision++;this.revision++;return true;
  }
  clear(){
    for(const r of this.rings){r.active=false;r.reset(++this.serial);}
    this.active=this.pointsActive=0;this.bind();this.lastTick=-1;this.geometryRevision++;this.revision++;
  }
  resetHistory(tick:number,w?:GridWorld){
    this.ledger=undefined;
    if(this.active)this.bind(w??this.world);
    for(const r of this.rings){
      r.reset(++this.serial);
      if(r.active)r.previousTick=tick;
    }
    this.refreshContext();this.lastTick=tick;this.revision++;
  }
  fillPositions(out:ProbePin[]){
    out.length=0;
    if(!this.pointsActive)return out;
    for(let j=0;j<4;j++)if(this.points[j].active)out.push(this.points[j]);
    return out;
  }
  positions(){return this.points.filter(p=>p.active).map(({id,generation,x,y})=>({id,generation,x,y}));}
  sample(s:SimulationEngine,bodies?:RigidBodySystem){
    if(!this.active||s.ticks<=0||s.ticks<=this.lastTick)return false;
    if(s.world!==this.world)this.bind(s.world);
    this.lastTick=s.ticks;
    const now=performance.now()-this.epoch;
    for(let j=0;j<8;j++){
      const r=this.rings[j];if(!r.active)continue;
      if(Math.max(r.x,r.x1)>=s.world.width||Math.max(r.y,r.y1)>=s.world.height)continue;
      // Larger calorimeters scan the full rectangle at 10Hz, not a lossy sparse spatial subsample.
      if(r.kind==='region'&&r.count&&(Math.abs(r.x-r.x1)+1)*(Math.abs(r.y-r.y1)+1)>16384
        &&s.ticks-r.previousTick<6)continue;
      const old=r.kind==='point'?r.latest('temperature'):NaN;r.begin(s.ticks,now,this.context);
      if(r.kind==='point')samplePoint(s,r,old);
      else if(r.kind==='line')sampleLine(s,r);
      else sampleRegion(s,r,bodies);
      r.previousTick=s.ticks;
    }
    this.revision++;return true;
  }
  private lightSlot(id:number,gen:number,tick:number,lux:number,available:number,key:string){
    const t=this.points[id-1];
    if(!t?.active||t.generation!==gen||!Number.isFinite(lux)||lux<0||available<tick
      ||!Number.isSafeInteger(available)||!Number.isSafeInteger(tick))return -1;
    const row=t.count-1-(t.latest('tick')-tick);
    if(row<0||row>=t.count||t.value(row,t.fieldIndex('tick'))!==tick||Number.isFinite(t.value(row,t.fieldIndex(key))))
      return -1;
    return t.row(row);
  }
  acceptLight(id:number,gen:number,tick:number,lux:number,available:number,frame:number,r:number,g:number,b:number){
    if(!Number.isFinite(r)||!Number.isFinite(g)||!Number.isFinite(b)||Math.min(r,g,b)<0)return false;
    const slot=this.lightSlot(id,gen,tick,lux,available,'irradiance');if(slot<0)return false;
    const t=this.points[id-1];t.store(slot,'irradiance',lux);t.store(slot,'red',r);
    t.store(slot,'green',g);t.store(slot,'blue',b);t.store(slot,'lightSourceTick',tick);
    t.store(slot,'lightAvailableTick',available);t.store(slot,'lightSourceFrame',frame);
    t.store(slot,'lightBackend',1);this.revision++;return true;
  }
  acceptLegacyLight(id:number,gen:number,tick:number,lux:number,available:number,frame:number){
    const slot=this.lightSlot(id,gen,tick,lux,available,'legacyLux');if(slot<0)return false;
    const t=this.points[id-1];t.store(slot,'legacyLux',lux);
    t.store(slot,'legacyAvailableTick',available);t.store(slot,'legacyFrame',frame);this.revision++;return true;
  }
  private object(r:ProbeRing,row:number):Record<string,number|string|null>{
    const obj:Record<string,number|string|null>={};
    r.fields.forEach((f,j)=>{obj[f]=finite(r.value(row,j));});
    if(r.kind==='point'&&typeof obj.material==='number'){
      obj.materialName=properties[obj.material].nameZh;obj.phaseName=properties[obj.material].phase;
    }
    if(r.kind==='region')for(let j=1;j<=5;j++){
      const m=obj['material'+j];obj['name'+j]=typeof m==='number'?properties[m].nameZh:null;
    }
    return obj;
  }
  snapshot(){
    return this.positions().map(p=>{
      const r=this.points[p.id-1];return {...p,samples:Array.from({length:r.count},(_,j)=>{
        const v=(key:string)=>finite(r.value(j,r.fieldIndex(key)));
        return {...this.object(r,j),context:r.contexts[r.row(j)],tick:v('tick')!,temperature:v('temperature')!,
          pressure:v('staticPressure')===null?null:v('staticPressure')!+(v('pulsePressure')??0),
          speed:v('speed'),oxygen:v('oxygen')===null?null:v('oxygen')!*100/20.95,
          fuel:v('fuelGas'),lux:v('irradiance')??v('legacyLux'),
          lightAvailableTick:v('lightAvailableTick')??v('legacyAvailableTick'),
          lightSourceFrame:v('lightSourceFrame')??v('legacyFrame')};
      })};
    });
  }
  toJSON(){
    return JSON.stringify({version:1,time:'timestampMs: monotonic ms since logger construction; seconds: tick/60',
      units:'model energy, relative air pressure / linear irradiance; gas groups are local gas-voxel %, not mole %',
      cadence:'One sample per solver tick; regions larger than 16384 pixels: full scan every six ticks.',
      rates:'rateN: net inventory; conversionRateN: committed chemistry, atmospheric reactions and phase changes only.',
      flux:'Signed crossings and Euler base-air flux separate. Enthalpy flux uses a 20 C reference.',
      probes:this.rings.filter(r=>r.active).map(r=>({kind:r.kind,id:r.id,x:r.x,y:r.y,x1:r.x1,y1:r.y1,
        rows:Array.from({length:r.count},(_,n)=>({...this.object(r,n),context:r.contexts[r.row(n)]}))}))});
  }
  toCSV(){
    const names=['kind','slot','x','y','x1','y1',...allFields.map(renamed),'preset','seed','factors_json'];
    const rows=[names.join(',')];
    for(const r of this.rings)if(r.active)for(let j=0;j<r.count;j++){
      const ctx=r.contexts[r.row(j)];
      const data=allFields.map(f=>{const n=r.value(j,r.fieldIndex(f));return Number.isFinite(n)?n:'';});
      rows.push([r.kind,r.id,r.x,r.y,r.x1,r.y1,...data,text(ctx?.preset),text(ctx?.seed),text(ctx?.factors)].join(','));
    }
    return rows.join('\r\n')+'\r\n';
  }
}
