import { cssColor, MATERIAL_COUNT } from '../core/materials';
import type { GameStructures } from '../game/GameStructures';

const colors=Array.from({length:MATERIAL_COUNT},(_,i)=>cssColor(i));
export class StructureEffects {
  private wasVisible=false;
  private x=0;
  private y=0;
  constructor(private readonly ctx:CanvasRenderingContext2D) {}
  private readonly stamp=(x:number,y:number,_rgba:number,_light:number,mat:number)=>{
    const px=Math.floor(x)-this.x,py=Math.floor(y)-this.y,c=this.ctx;
    if(px<0||py<0||px>=c.canvas.width||py>=c.canvas.height)return;
    c.fillStyle=colors[mat]??'#aaa';
    c.fillRect(px,py,1,1);
  };
  draw(system:GameStructures,ox:number,oy:number,tick:number,canvasFallback:boolean) {
    const stress=system.support;
    const visible=Boolean(stress?.warningCount||canvasFallback&&system.bodies?.count);
    if(!visible&&!this.wasVisible)return;
    this.wasVisible=visible;
    const c=this.ctx;
    c.clearRect(0,0,c.canvas.width,c.canvas.height);
    if(!visible)return;
    this.x=ox;this.y=oy;
    if(canvasFallback)system.bodies?.forEachPixel(this.stamp);
    if(!stress)return;
    for(let i=0;i<16;i++){
      const w=stress.warningAt(i);
      if(!w || w.x<ox-32 || w.x>ox+c.canvas.width+32 || w.y<oy-24 || w.y>oy+c.canvas.height+24)continue;
      const left=w.x-ox,top=w.y-oy,age=Math.max(0,tick-w.startTick);
      const shake=(tick&1)?0.45:-0.45;
      c.strokeStyle=age%9<5?'#ffd07b':'#e17f4b';
      c.beginPath();c.moveTo(left-7,top-9);c.lineTo(left-1,top-5+shake);
      c.lineTo(left-3,top-2);c.lineTo(left+4,top+1+shake);c.lineTo(left+2,top+6);
      c.stroke();
    }
  }
}
