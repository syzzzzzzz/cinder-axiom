import type { EventSite } from './RandomEventRegistry';

// A silhouette is visible before a player is close enough to read its one-line interaction hint.
export function regionalInstrument(c:CanvasRenderingContext2D,q:EventSite,t:number){
  const active=q.state!=='complete',lit=active&&(q.displaced||q.powered),p=q.progress,up=q.powered>0;
  const line=(...points:number[])=>{c.beginPath();c.moveTo(points[0],points[1]);
    for(let i=2;i<points.length;i+=2)c.lineTo(points[i],points[i+1]);c.stroke();};
  c.strokeStyle=active?'#ba9b69':'#655d55';c.lineWidth=1;
  switch(q.id){
    case 'gallery_key':
      line(-7,-3,-7,-13,6,-13,6,-9);c.fillRect(-8,-3,15,2);
      if(active){c.save();c.translate(0,q.field?.key==='loose'?-4:-9);
        c.strokeStyle=c.fillStyle='#ffda78';c.strokeRect(-4,-2,3,3);c.fillRect(0,-1,6,1);c.fillRect(3,0,1,2);
        c.restore();}return;
    case 'silt_press':
      line(-6,-3,-6,-13,-1,-13,-1,-8);c.fillRect(-4,-8,6,2);
      line(-6,-5,-3,-2,3,-2,6,-5);line(-1,-12,5,-15);break;
    case 'cinder_sieve':
      line(-7,-10,5,-8,2,-3,-5,-5,-7,-10);line(5,-8,9,-11);
      for(let x=-4;x<4;x+=3)line(x,-8,x-1,-5);break;
    case 'condensate_sampler':
      line(-8,-11,-4,-14,0,-12,0,-8,4,-8,4,-6);
      line(1,-6,1,-2,7,-2,7,-6);c.fillStyle=p?'#80cddd':'#6d8188';c.fillRect(2,-4,4,1);break;
    case 'quench_sampler':
      line(-7,-6,-5,-2,5,-2,7,-6);c.fillStyle=p?'#ff8e62':'#8b7a75';c.fillRect(-1,-13,2,8);
      line(0,-12,6,-15);break;
    case 'vent_kite':{
      const a=lit?Math.round(Math.sin(t*.16)*2):0;
      line(-5,-2,-5,-14,0,-14,3,-11+a,7,-12+a);line(-5,-14,0,-11,3,-10+a);break;}
    case 'crystal_resonator':
      line(-6,-13,-6,-7,-2,-5,2,-7,2,-13);line(-2,-5,-2,-2);
      line(4,-11,4,-6,6,-5,8,-6,8,-11);break;
  }
  if(lit){c.fillStyle=up?'#ffe9a4':'#81ced4';c.fillRect(-1,-1,up?4:2,1);}
}
