import type { LabProbes } from '../lab/LabProbes';
import { PROBE_COLORS } from './VirtualProbes';
import { number } from './ProbeTelemetryFields';

/** Read rows directly from the fixed rings; missing observations make gaps, never zero-valued samples. */
export function drawProbeGraph(canvas:HTMLCanvasElement,model:LabProbes,channel:string) {
  const ctx=canvas.getContext('2d');
  if(!ctx)return;
  const multi=channel==='overview';
  const kind=channel==='totalCurrent'?'line':channel==='magneticFlux'||channel==='fluxRate'?'region':'point';
  const count=kind==='point'?4:2;
  const w=Math.max(170,Math.round(canvas.clientWidth)), h=multi?210:116;
  if(canvas.style.height!== (multi?'210px':'116px'))canvas.style.height=multi?'210px':'116px';
  const dpr=Math.min(2,window.devicePixelRatio||1);
  if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){
    canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
  }
  ctx.setTransform(dpr,0,0,dpr,0,0);
  ctx.fillStyle='#111e28';ctx.fillRect(0,0,w,h);
  if(multi)return overview(ctx,model,w);
  const left=40,top=10,right=w-8,bottom=h-21;
  let end=0,lo=Infinity,hi=-Infinity;
  for(let id=1;id<=count;id++){
    const r=model.history(kind,id);
    if(r.active&&r.count)end=Math.max(end,r.value(r.count-1,r.fieldIndex('tick')));
  }
  const start=end-599;
  for(let id=1;id<=count;id++){
    const r=model.history(kind,id);if(!r.active||!r.count)continue;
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
  if(!hasData){ctx.fillText('等待对应仪器有效读数',left+8,top+23);return;}
  for(let id=1;id<=count;id++){
    const r=model.history(kind,id);if(!r.active||!r.count)continue;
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

const traces = ['temperature','staticPressure','speed','voltage','currentDensity','magneticMagnitude','magneticFlux'];
const titles = ['T','P','|v|','V','|J|','|B|','ΦB'];

/** All CH/R tracks use the same clock. Fixed rings only; gaps are not interpolated. */
function overview(ctx: CanvasRenderingContext2D, model: LabProbes, width: number) {
  let end=0;
  for(let i=0;i<6;i++){
    const r=i<4?model.history('point',i+1):model.history('region',i-3);
    if(r.active&&r.count)end=Math.max(end,r.latest('tick'));
  }
  ctx.font='11px ui-monospace,monospace';
  ctx.textAlign='left';
  ctx.lineWidth=1;
  for(let i=0;i<traces.length;i++){
    const region=i===6, top=i*30;
    let lo=Infinity,hi=-Infinity;
    ctx.fillStyle='#a4bab8';
    ctx.fillText(titles[i],3,top+19);
    ctx.fillStyle='#2f484f';
    ctx.fillRect(29,top+28,width-32,1);
    for(let pass=0;pass<2;pass++)for(let id=1;id<=(region?2:4);id++){
      const r=model.history(region?'region':'point',id);
      if(!r.active||!r.count)continue;
      const col=r.fieldIndex(traces[i]), tick=r.fieldIndex('tick');
      ctx.strokeStyle=ctx.fillStyle=PROBE_COLORS[id-1];
      ctx.beginPath();
      let last=-Infinity;
      for(let j=0;j<r.count;j++){
        const t=r.value(j,tick),v=r.value(j,col);
        if(t<end-599||!Number.isFinite(v))continue;
        if(!pass){lo=Math.min(lo,v);hi=Math.max(hi,v);continue;}
        const x=width-4-(end-t)*(width-33)/599,y=top+25-(hi>lo?22*(v-lo)/(hi-lo):11);
        if(last+1===t)ctx.lineTo(x,y);
        else{ctx.moveTo(x,y);ctx.fillRect(x-1,y-1,2,2);}
        last=t;
      }
      if(pass)ctx.stroke();
    }
    if(!Number.isFinite(lo))ctx.fillText('—',33,top+19);
  }
}
