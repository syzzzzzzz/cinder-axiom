import type { LabProbes, ProbeKind } from '../lab/LabProbes';
import { PROBE_COLORS } from './VirtualProbes';
import { name, PROBE_KINDS } from './ProbeTelemetryFields';

const ns='http://www.w3.org/2000/svg';
type View = {x:number;y:number;width:number;height:number};
const make=<K extends keyof SVGElementTagNameMap>(k:K)=>document.createElementNS(ns,k);
function mark(group:SVGGElement, kind:ProbeKind, x:number,y:number,x1:number,y1:number) {
  const shape=group.firstElementChild!, text=group.lastElementChild!;
  if(kind==='point'){
    shape.setAttribute('cx',String(x));shape.setAttribute('cy',String(y));shape.setAttribute('r','2.2');
  }else if(kind==='line'){
    shape.setAttribute('x1',String(x));shape.setAttribute('y1',String(y));
    shape.setAttribute('x2',String(x1));shape.setAttribute('y2',String(y1));
  }else{
    shape.setAttribute('x',String(Math.min(x,x1)));shape.setAttribute('y',String(Math.min(y,y1)));
    shape.setAttribute('width',String(Math.abs(x1-x)+1));shape.setAttribute('height',String(Math.abs(y1-y)+1));
  }
  text.setAttribute('x',String(x+3));text.setAttribute('y',String(Math.max(7,y-3)));
}
function createMark(kind:ProbeKind,label:string,color:string) {
  const g=make('g'), s=kind==='point'?make('circle'):kind==='line'?make('line'):make('rect'), t=make('text');
  t.textContent=label;s.setAttribute('vector-effect','non-scaling-stroke');
  s.setAttribute('fill',kind==='region'?color:'none');s.setAttribute('fill-opacity','.07');
  s.setAttribute('stroke',color);s.setAttribute('stroke-width','1.5');t.setAttribute('fill',color);
  g.append(s,t);g.style.display='none';return g;
}
export class ProbeGeometryOverlay {
  private readonly svg=make('svg');
  private readonly nodes:SVGGElement[]=[];
  private readonly cache=new Int32Array(40).fill(-1);
  private readonly drafts={line:createMark('line','L…','#f5d38d'),region:createMark('region','R…','#e5addb')};
  private vx=-1;private vy=-1;private vw=-1;private vh=-1;
  constructor(stage:HTMLElement){
    this.svg.id='probeShapes';this.svg.setAttribute('aria-hidden','true');
    for(const kind of PROBE_KINDS)for(let i=1;i<=(kind==='point'?4:2);i++){
      const color=kind==='point'?PROBE_COLORS[i-1]:kind==='line'?'#f5d38d':'#e5addb';
      const g=createMark(kind,name(kind,i),color);this.nodes.push(g);this.svg.append(g);
    }
    this.svg.append(this.drafts.line,this.drafts.region);stage.append(this.svg);
  }
  visible(v:boolean){this.svg.style.display=v?'':'none';}
  viewportChanged(v:View){return this.vx!==v.x||this.vy!==v.y||this.vw!==v.width||this.vh!==v.height;}
  sync(model:LabProbes,v:View){
    if(this.vx!==v.x||this.vy!==v.y||this.vw!==v.width||this.vh!==v.height){
      this.vx=v.x;this.vy=v.y;this.vw=v.width;this.vh=v.height;
      this.svg.setAttribute('viewBox',v.x+' '+v.y+' '+v.width+' '+v.height);
    }
    let slot=0;
    for(const kind of PROBE_KINDS)for(let i=1;i<=(kind==='point'?4:2);i++,slot++){
      const r=model.history(kind,i),c=this.cache,k=slot*5,a=Number(r.active);
      if(c[k]===a&&c[k+1]===r.x&&c[k+2]===r.y&&c[k+3]===r.x1&&c[k+4]===r.y1)continue;
      c[k]=a;c[k+1]=r.x;c[k+2]=r.y;c[k+3]=r.x1;c[k+4]=r.y1;
      const g=this.nodes[slot];g.style.display=a?'':'none';
      if(a)mark(g,kind,r.x,r.y,r.x1,r.y1);
    }
  }
  preview(kind:'line'|'region',x:number,y:number,x1:number,y1:number){
    const g=this.drafts[kind];g.style.display='';mark(g,kind,x,y,x1,y1);
  }
  cancel(){this.drafts.line.style.display=this.drafts.region.style.display='none';}
}
