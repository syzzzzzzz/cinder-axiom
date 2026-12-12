import type { LabProbes } from '../lab/LabProbes';
import { PROBE_COLORS } from './VirtualProbes';
import { number } from './ProbeTelemetryFields';

/** Read rows directly from the fixed rings; missing observations make gaps, never zero-valued samples. */
export function drawProbeGraph(canvas:HTMLCanvasElement,model:LabProbes,channel:string) {
  const ctx=canvas.getContext('2d');
  if(!ctx)return;
  const w=Math.max(170,Math.round(canvas.clientWidth)), h=116;
  const dpr=Math.min(2,window.devicePixelRatio||1);
  if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){
    canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
  }
  ctx.setTransform(dpr,0,0,dpr,0,0);
  ctx.fillStyle='#111e28';ctx.fillRect(0,0,w,h);
  const left=40,top=10,right=w-8,bottom=h-21;
  let end=0,lo=Infinity,hi=-Infinity;
  for(let id=1;id<=4;id++){
    const r=model.history('point',id);
    if(r.active&&r.count)end=Math.max(end,r.value(r.count-1,r.fieldIndex('tick')));
  }
  const start=end-599;
  for(let id=1;id<=4;id++){
    const r=model.history('point',id);if(!r.active||!r.count)continue;
    const col=r.fieldIndex(channel),tick=r.fieldIndex('tick');
    for(let j=0;j<r.count;j++){
      if(r.value(j,tick)<start)continue;
      const v=r.value(j,col);
      if(Number.isFinite(v)){lo=Math.min(lo,v);hi=Math.max(hi,v);}
    }
  }
  let hasData=true;
  if(!Number.isFinite(lo)){lo=0;hi=1;hasData=false;}
  else if(lo===hi){const pad=Math.max(0.01,Math.abs(lo)*0.02);lo-=pad;hi+=pad;}
  ctx.lineWidth=1;ctx.strokeStyle='#2f484f';ctx.beginPath();
  for(let n=0;n<=4;n++){
    const x=left+n*(right-left)/4,y=top+n*(bottom-top)/4;
    ctx.moveTo(x,top);ctx.lineTo(x,bottom);ctx.moveTo(left,y);ctx.lineTo(right,y);
  }
  ctx.stroke();ctx.fillStyle='#a4bab8';ctx.font='10px ui-monospace,monospace';ctx.textAlign='left';
  ctx.fillText(number(hi),2,top+4,left-4);ctx.fillText(number(lo),2,bottom,left-4);
  ctx.fillText('−10 s',left,h-5);ctx.textAlign='right';ctx.fillText('t'+end,right,h-5);ctx.textAlign='left';
  if(!hasData){ctx.fillText('等待有效点探针读数',left+8,top+23);return;}
  for(let id=1;id<=4;id++){
    const r=model.history('point',id);if(!r.active||!r.count)continue;
    const col=r.fieldIndex(channel),tick=r.fieldIndex('tick');
    ctx.strokeStyle=ctx.fillStyle=PROBE_COLORS[id-1];ctx.lineWidth=1.35;ctx.beginPath();
    let last=-Infinity;
    for(let j=0;j<r.count;j++){
      const t=r.value(j,tick),v=r.value(j,col);if(t<start||!Number.isFinite(v))continue;
      const x=left+(right-left)*(t-start)/599,y=bottom-(bottom-top)*(v-lo)/(hi-lo);
      if(t!==last+1){ctx.moveTo(x,y);ctx.fillRect(x-1,y-1,2,2);}else ctx.lineTo(x,y);
      last=t;
    }
    ctx.stroke();
  }
}
