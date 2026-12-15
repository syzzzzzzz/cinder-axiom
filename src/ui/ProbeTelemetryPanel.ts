import type { LabProbes, ProbeKind } from '../lab/LabProbes';
import type { SimulationEngine } from '../core/SimulationEngine';
import type { GameSession } from '../game/GameSession';
import { controlsMarkup, panelMarkup, deliverProbeFile } from './VirtualProbesPanel';
import { drawProbeGraph } from './VirtualProbesGraph';
import { CHANNELS, fields, formatReading, name, PROBE_KINDS } from './ProbeTelemetryFields';
import { ProbeGeometryOverlay } from './ProbeGeometryOverlay';
import './virtual-probes.css';

type Viewport = {x:number;y:number;width:number;height:number};
const slots=(kind:ProbeKind)=>kind==='point'?4:2;
export class ProbeTelemetryPanel {
  private readonly stage=document.getElementById('stage')!;
  private readonly controls=document.createElement('div');
  private readonly scope=document.createElement('aside');
  private readonly hint=document.createElement('output');
  private hintTimer=0;
  private readonly dock=document.createElement('div');
  private readonly plot:HTMLCanvasElement;
  private readonly shape:HTMLSelectElement;
  private readonly slot:HTMLSelectElement;
  private readonly metric:HTMLSelectElement;
  private readonly tool:HTMLButtonElement;
  private readonly toggle:HTMLButtonElement;
  private readonly quick:HTMLButtonElement;
  private readonly fold:HTMLButtonElement;
  private readonly reading:HTMLElement;
  private readonly status:HTMLElement;
  private readonly caption:HTMLElement;
  private readonly details:HTMLDetailsElement;
  private readonly values:HTMLElement;
  private readonly massControls:HTMLElement;
  private readonly massValues:HTMLElement;
  private massWorld?: SimulationEngine['world'];
  private massSlot=0;
  private massTick=-1;
  private readonly marks:ProbeGeometryOverlay;
  private readonly roster:HTMLButtonElement[]=[];
  private readonly actions:HTMLButtonElement[]=[];
  private kind:ProbeKind='point';
  private focusKind:ProbeKind='point';
  private focusSlot=1;
  private active=false;
  private expanded=false;
  private armed=false;
  private drag=-1;
  private x0=0;private y0=0;
  private painted=-1;
  private refreshed=-1;
  private frameAt=-100;
  private forced=true;
  private fieldType:ProbeKind|null=null;
  private rows:HTMLElement[]=[];
  constructor(private readonly model:LabProbes, private readonly session:GameSession,surface:HTMLCanvasElement) {
    this.controls.id='probeControls';this.controls.hidden=true;this.controls.innerHTML=controlsMarkup;
    this.scope.id='probeScope';this.scope.hidden=true;this.scope.innerHTML=panelMarkup;
    this.controls.setAttribute('aria-label','科学仪器工具');this.scope.setAttribute('aria-label','探针遥测面板');
    this.stage.before(this.controls);this.stage.after(this.dock);
    this.hint.id='probeTouchHint';this.hint.hidden=true;this.stage.append(this.hint);
    this.marks=new ProbeGeometryOverlay(this.stage);this.marks.visible(false);
    const wide=window.matchMedia('(min-width: 761px)');
    const redock=()=>{(wide.matches?this.stage:this.dock).append(this.scope);this.forced=true;};
    wide.addEventListener('change',redock);redock();
    const get=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
    this.shape=get('probeShape');this.slot=get('probeSlot');this.metric=get('probeChannel');
    this.tool=get('probeTool');this.toggle=get('probePanelToggle');this.status=get('probeHelp');
    this.plot=get('probeScopeChart');this.caption=get('probeCaption');this.details=get('probeDetails');
    this.values=get('probeValues');
    this.massControls=get('probeMassActions');this.massValues=get('probeMassValues');
    get<HTMLButtonElement>('probeMassStart').onclick=()=>this.startMass();
    get<HTMLButtonElement>('probeMassRead').onclick=()=>this.readMass();
    for(const [key,label] of Object.entries(CHANNELS))this.metric.add(new Option(label,key));
    this.shape.onchange=()=>{this.kind=this.shape.value as ProbeKind;this.cancel();this.resetSlots();};
    this.quick=get('probeQuick');this.fold=get('probeFold');this.reading=get('probeReading');
    this.tool.onclick=this.quick.onclick=()=>this.arm(!this.armed);
    this.toggle.onclick=()=>this.setOpen(!this.expanded);
    get('probeClose').onclick=()=>this.setOpen(false);
    this.fold.onclick=()=>this.compact(this.scope.dataset.compact!=='true');
    this.metric.onchange=this.details.ontoggle=()=>{this.forced=true;};
    const roster=get('probeRoster');
    for(const kind of PROBE_KINDS)for(let id=1;id<=slots(kind);id++){
      const b=document.createElement('button');b.type='button';b.hidden=true;b.textContent=name(kind,id);
      b.id=kind==='point'?'probeRead'+id:'probeRead'+name(kind,id);
      b.onclick=()=>{this.focusKind=kind;this.focusSlot=id;this.forced=true;};roster.append(b);this.roster.push(b);
    }
    for(const id of ['probeCsv','probeJson','probeClear','probeRemove'])this.actions.push(get(id));
    this.actions[0].onclick=()=>deliverProbeFile(this.model.toCSV(),'csv',this.scope);
    this.actions[1].onclick=()=>deliverProbeFile(this.model.toJSON(),'json',this.scope);
    this.actions[2].onclick=()=>{
      this.model.resetHistory(this.session.sim.ticks);
      this.status.textContent='数据已清空，仪器位置保留。';
    };
    this.actions[3].onclick=()=>{this.model.removeProbe(this.focusKind,this.focusSlot);this.forced=true;};
    this.stage.addEventListener('wind-device-armed',()=>this.cancel());
    this.stage.addEventListener('lab-brush-armed',()=>{
      this.cancel();
      if(this.touch()&&this.expanded)this.compact(true);
    });
    this.bindDrag(surface);this.resetSlots();
  }
  private touch(){return document.body.classList.contains('touch-enabled');}
  private compact(on:boolean){
    this.scope.dataset.compact=String(on);
    this.scope.scrollTop=0;
    this.fold.textContent=on?'详情':'收起';
    this.fold.setAttribute('aria-expanded',String(!on));
    this.forced=true;
  }
  private setOpen(open:boolean){
    this.expanded=open;this.scope.hidden=!open;
    this.toggle.setAttribute('aria-expanded',String(open));
    this.compact(true);
    if(this.touch()){
      this.cancel();
      this.stage.dispatchEvent(new Event('lab-scope-toggled'));
    }
  }
  private startMass() {
    if (this.focusKind!=='region'||!this.model.history('region',this.focusSlot).active) return;
    this.model.beginMassLedger(this.focusSlot);
    this.massWorld=this.session.sim.world;
    this.massSlot=this.focusSlot;
    this.massTick=this.session.sim.ticks;
    this.massValues.textContent='R'+this.massSlot+' · 质量记账从第 '+this.massTick+' 步开始。';
  }
  private readMass() {
    const sim=this.session.sim;
    if (this.massWorld!==sim.world || sim.ticks<this.massTick || this.massSlot!==this.focusSlot) {
      this.massValues.textContent='当前区域未开始记账。';return;
    }
    try {
      const m=this.model.massBalance();
      const state=m.closed?'闭合':m.balanced?'开放边界':'账目未闭合';
      this.massValues.textContent=state+' · 第 '+this.massTick+'–'+sim.ticks+' 步 · 流入 '+m.inflow+
        ' / 流出 '+m.outflow+' · 余差 '+m.residual+'（求解器量子）';
    } catch { this.massValues.textContent='区域已更换，请重新开始记账。'; }
  }
  private resetSlots(){
    this.slot.replaceChildren(new Option('下一个空位','auto'));
    for(let i=1;i<=slots(this.kind);i++)this.slot.add(new Option(name(this.kind,i),String(i)));
    this.tool.textContent=this.kind==='point'?'投放点探针':this.kind==='line'?'拖放截面线':'量热 / 磁通框';
    this.quick.textContent=this.quickLabel();
    this.status.textContent=this.kind==='point'?'点击记录一个世界像素。':
      this.kind==='line'?'从 A 拖至 B 定义截面及正法向；反向拖拽会翻转有向通量。':'拖拽对角点测热量与磁通。电磁读数为求解器单位。';
  }
  private quickLabel(){return this.kind==='point'?'＋点探针':this.kind==='line'?'＋截面线':'＋量热框';}
  private showHint(message:string,timeout=0){
    window.clearTimeout(this.hintTimer);
    this.hint.hidden=!message;
    this.hint.textContent=message;
    if(timeout)this.hintTimer=window.setTimeout(()=>{this.hint.hidden=true;},timeout);
  }
  private arm(yes:boolean){
    this.armed=yes;this.drag=-1;this.marks.cancel();
    this.quick.setAttribute('aria-pressed',String(yes));
    this.quick.textContent=yes?'取消投放':this.quickLabel();
    if(yes&&this.touch())this.compact(true);
    const action=this.kind==='point'?'点按放置探针':this.kind==='line'?'拖出截面线':'拖出量热框';
    this.showHint(yes&&this.touch()?action+' · 一次后恢复画笔':'');
    this.tool.setAttribute('aria-pressed',String(yes));this.stage.classList.toggle('probe-armed',yes);
    if(yes)this.stage.dispatchEvent(new Event('lab-probe-armed'));
  }
  private cancel(){this.arm(false);}
  private nextId(){
    if(this.slot.value!=='auto')return Number(this.slot.value);
    for(let i=1;i<=slots(this.kind);i++)if(!this.model.history(this.kind,i).active)return i;
    return 0;
  }
  private place(x:number,y:number,x1:number,y1:number,sim:SimulationEngine){
    // Touch instruments live in a closed drawer: return the very next gesture to paint,
    // even if the slot is full or the attempted line has no length.
    const once=this.touch();
    if(once)this.cancel();
    const id=this.nextId();
    if(!id){
      this.status.textContent='此类仪器位已满，请指定编号移动已有仪器。';
      if(once)this.showHint('通道已满 · 请到工具中指定编号',2400);
      return;
    }
    const ok=this.kind==='point'?this.model.placePoint(id,x,y,sim):
      this.kind==='line'?this.model.placeLine(id,x,y,x1,y1,sim):this.model.placeRegion(id,x,y,x1,y1,sim);
    if(!ok){
      this.status.textContent='无效范围：两端应位于世界内，截面不可为零长。';
      if(once)this.showHint('范围无效 · 已恢复画笔',1800);
      return;
    }
    this.focusKind=this.kind;this.focusSlot=id;this.forced=true;
    this.status.textContent=name(this.kind,id)+(once?' 已固定，已恢复画笔。':' 已固定。继续放置或再次点击工具返回画笔。');
  }
  capturePlacement(sandbox:boolean,x:number,y:number,sim:SimulationEngine){
    if(!sandbox||!this.armed||this.kind!=='point')return false;
    this.place(x,y,x,y,sim);return true;
  }
  private bindDrag(canvas:HTMLCanvasElement){
    const point=(e:PointerEvent)=>{
      const v=this.session.viewport,b=canvas.getBoundingClientRect();
      return {
        x:v.x+Math.max(0,Math.min(v.width-1,Math.floor((e.clientX-b.left)*v.width/b.width))),
        y:v.y+Math.max(0,Math.min(v.height-1,Math.floor((e.clientY-b.top)*v.height/b.height))),
      };
    };
    const take=(e:PointerEvent)=>{e.preventDefault();e.stopImmediatePropagation();};
    canvas.addEventListener('pointerdown',e=>{
      if(!this.active||!this.armed||this.kind==='point'||this.drag!==-1||e.button!==0||
        this.session.pausedByMenu||this.session.benchmarkActive)return;
      take(e);const p=point(e);this.x0=p.x;this.y0=p.y;this.drag=e.pointerId;canvas.setPointerCapture(e.pointerId);
      this.marks.preview(this.kind,p.x,p.y,p.x,p.y);
    },true);
    canvas.addEventListener('pointermove',e=>{
      if(this.drag!==e.pointerId||this.kind==='point')return;
      take(e);const p=point(e);this.marks.preview(this.kind,this.x0,this.y0,p.x,p.y);
    },true);
    canvas.addEventListener('pointerup',e=>{
      if(this.drag!==e.pointerId||this.kind==='point')return;
      take(e);const p=point(e);this.drag=-1;this.marks.cancel();this.place(this.x0,this.y0,p.x,p.y,this.session.sim);
    },true);
    for(const event of ['pointercancel','lostpointercapture'])canvas.addEventListener(event,()=>{
      if(this.drag!==-1){this.drag=-1;this.marks.cancel();}
    },true);
  }
  render(visible:boolean,v:Viewport){
    if(!visible&&!this.active)return;
    if(this.active!==visible){
      this.active=visible;this.controls.hidden=!visible;this.scope.hidden=!visible||!this.expanded;
      this.marks.visible(visible);this.forced=true;
      if(!visible){this.cancel();return;}
    }
    const tracking=this.model.hasInstruments||this.drag!==-1;
    if(this.model.geometryRevision!==this.painted||(tracking&&this.marks.viewportChanged(v))){
      this.marks.sync(this.model,v);this.painted=this.model.geometryRevision;
    }
    if(!this.expanded){this.forced=false;return;}
    if(!this.forced&&this.refreshed===this.model.revision)return;
    const now=performance.now();if(!this.forced&&now-this.frameAt<125)return;
    this.refreshed=this.model.revision;this.forced=false;this.frameAt=now;
    let active=0,j=0,firstKind:ProbeKind='point',firstId=1;
    for(const kind of PROBE_KINDS)for(let id=1;id<=slots(kind);id++,j++){
      const a=this.model.history(kind,id).active;this.roster[j].hidden=!a;
      if(a){if(!active){firstKind=kind;firstId=id;}active++;}
    }
    this.plot.hidden=!active;
    this.actions[0].disabled=this.actions[1].disabled=this.actions[2].disabled=!this.model.recordsCount;
    this.actions[3].disabled=!active;
    if(!active){
      this.massControls.hidden=true;
      this.reading.textContent='点上方「＋」后在画布放置仪器';
      this.caption.textContent='尚无仪器。先选择类型，再在画布上点按或拖放。';this.values.replaceChildren();
      this.fieldType=null;return;}
    if(!this.model.history(this.focusKind,this.focusSlot).active){this.focusKind=firstKind;this.focusSlot=firstId;}
    j=0;for(const kind of PROBE_KINDS)for(let id=1;id<=slots(kind);id++,j++){
      this.roster[j].setAttribute('aria-pressed',String(this.focusSlot===id&&this.focusKind===kind));
    }
    this.massControls.hidden=this.focusKind!=='region';
    if (!this.massControls.hidden && (this.massSlot!==this.focusSlot || this.massWorld!==this.session.sim.world)) {
      this.massValues.textContent='选择区域后可开始记账。';
    }
    drawProbeGraph(this.plot,this.model,this.metric.value,this.touch()&&this.scope.dataset.compact==='true');
    this.showDetail();
  }
  private showDetail(){
    const kind=this.focusKind,id=this.focusSlot,r=this.model.history(kind,id),j=r.count-1;
    const metric=r.fieldIndex(this.metric.value)>=0?this.metric.value:
      kind==='point'?'temperature':kind==='line'?'meanNormalVelocity':'meanTemperature';
    const val=j<0?'等待模拟步':formatReading(metric,r.value(j,r.fieldIndex(metric)));
    this.reading.textContent=name(kind,id)+' · '+(fields[metric]??metric)+' '+val;
    this.caption.textContent=name(kind,id)+' · ('+r.x+', '+r.y+')'+
      (kind==='point'?'':' → ('+r.x1+', '+r.y1+')')+'　'+(fields[metric]??metric)+' '+val+'　'+r.count+' 行';
    if(kind==='region'&&(Math.abs(r.x-r.x1)+1)*(Math.abs(r.y-r.y1)+1)>16384){
      this.caption.textContent+=' · 大区域完整扫描 10 Hz';
    }
    if(!this.details.open)return;
    if(this.fieldType!==kind){
      this.fieldType=kind;this.rows=[];this.values.replaceChildren();
      for(const field of r.fields){
        const k=document.createElement('dt'),v=document.createElement('dd');k.textContent=fields[field]??field;
        this.values.append(k,v);this.rows.push(v);
      }
    }
    for(let c=0;c<r.fields.length;c++)this.rows[c].textContent=j<0?'—':formatReading(r.fields[c],r.value(j,c));
  }
}
