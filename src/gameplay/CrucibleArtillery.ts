import type { SimulationEngine } from '../core/SimulationEngine';
import type { Player } from './Player';
import * as M from '../core/materials';
import type { LightField } from '../render/LightField';
type Bolt = { x:number; y:number; vx:number; vy:number; life:number; hot:boolean };
export interface BossView { x:number; y:number; width:number; height:number }

export class CrucibleArtillery {
  private bolts: Bolt[] = [];
  get count() { return this.bolts.length; }
  clear() { this.bolts.length=0; }
  fire(x:number,y:number,ax:number,ay:number,lava:boolean) {
    const dir=Math.atan2(ay-y,ax-x), speed = lava ? 2.1 : 2.6;
    const offsets = lava ? [-0.14,0,0.14] : [-0.35,-0.16,0,0.16,0.35];
    for(const offset of offsets) {
      const a=dir+offset;
      this.bolts.push({x:x+42*Math.cos(a), y:y+42*Math.sin(a), vx:speed*Math.cos(a),
        vy:speed*Math.sin(a)-(lava?0.44:0), hot:lava,life:190});
    }
    return offsets.length;
  }
  step(s:SimulationEngine,p:Player) {
    this.bolts=this.bolts.filter(b=>{
      const w=s.world, x=b.x,y=b.y;
      if(b.hot) b.vy+=0.011;
      if(s.airflow.couplingEnabled) {
        b.vx+=s.airflow.velocityX(x,y)*0.018;
        b.vy+=s.airflow.velocityY(x,y)*0.022;
      }
      const n=Math.max(1,Math.ceil(Math.hypot(b.vx,b.vy)));
      let lx=Math.floor(x),ly=Math.floor(y);
      for(let j=1;j<=n;j++){
        const a=Math.floor(x+b.vx*j/n), c=Math.floor(y+b.vy*j/n);
        if(a<0||c<0||a>=w.width||c>=w.height) return false;
        const m=w.mat[a+c*w.width], hit=a>=p.x && a<p.x+p.width && c>=p.y && c<p.y+p.height;
        if(hit || (m!==M.AIR && M.phase[m]!==M.GAS)){
          if(hit && !p.dead) p.hurt(b.hot?18:13,b.hot?'炉心熔岩弹':'炉心火扇');
          for(const [sx,sy] of [[lx,ly],[lx-1,ly],[lx+1,ly],[lx,ly-1]])
            if(sx>=0 && sy>=0 && sx<w.width && sy<w.height && w.mat[sx+sy*w.width]===M.AIR)
              s.brush(sx,sy,0,b.hot?M.LAVA:M.FIRE);
          return false;
        }
        lx=a; ly=c;
      }
      b.x=x+b.vx; b.y=y+b.vy;
      return --b.life>0;
    });
  }
  draw(c:CanvasRenderingContext2D) {
    for(const b of this.bolts) {
      c.fillStyle=b.hot?'#ee662c':'#f88e46'; c.fillRect(Math.floor(b.x)-2,Math.floor(b.y)-2,5,4);
      c.fillStyle='#ffcc74'; c.fillRect(Math.floor(b.x)-1,Math.floor(b.y)-1,2,2);
    }
  }
  light(f:LightField) { for(const b of this.bolts) f.emit(b.x|0,b.y|0,246,101,28); }
}
