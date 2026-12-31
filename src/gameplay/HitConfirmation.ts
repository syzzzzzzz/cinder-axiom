import { reducedMotion } from '../ui/MotionPreference';

const N = 32, LIFE = 13;
export type ContactCue = 'strike' | 'guard';

/** Bounded rendering only: no cells, particles, camera displacement or checkpoint state. */
export class HitConfirmation {
  private readonly px = new Float32Array(N);
  private readonly py = new Float32Array(N);
  private readonly dx = new Float32Array(N);
  private readonly dy = new Float32Array(N);
  private readonly born = new Int32Array(N).fill(-LIFE-1);
  private readonly ink = new Uint8Array(N);
  private cursor = 0;
  private recent = -LIFE-1;
  clear() { this.cursor = 0; this.recent=-LIFE-1; this.born.fill(-LIFE-1); }
  add(t: number,x: number,y: number,dx: number,dy: number,damage: number,fatal: boolean) {
    const i = this.cursor++ & (N-1); this.recent=t;
    this.px[i]=x; this.py[i]=y; this.dx[i]=dx; this.dy[i]=dy; this.born[i]=t;
    this.ink[i]=fatal?2:damage>0?1:0;
  }
  draw(c: CanvasRenderingContext2D,tick: number) {
    if(tick-this.recent>=LIFE)return;
    const still=reducedMotion();
    c.save(); c.lineWidth=.85;
    for(let i=0;i<N;i++) {
      const age=tick-this.born[i]; if(age<0||age>=LIFE)continue;
      const k=this.ink[i], dx=this.dx[i],dy=this.dy[i], x=this.px[i],y=this.py[i];
      const r=still?3:2+age*.53+(k===2?3:0);
      c.globalAlpha=Math.min(1,(LIFE-age)/7);
      c.strokeStyle=k===0?'#99cbdf':k===2?'#ffcd72':'#ffe6b5';
      c.fillStyle=c.strokeStyle;
      // Guard: parallel deflected facets. Flesh: radial wedges in the incoming direction.
      c.beginPath();
      for(const side of [-1,1]) {
        c.moveTo(x-dy*r*side-dx*2,y+dx*r*side-dy*2);
        c.lineTo(x-dy*(r+2)*side+dx*(k===0?-3:3),y+dx*(r+2)*side+dy*(k===0?-3:3));
        if(k!==0&&!still)c.fillRect(x+dx*(r+1)-dy*side*r,y+dy*(r+1)+dx*side*r,1.3,1.3);
      }
      if(k!==0){c.moveTo(x+dx*r,y+dy*r);c.lineTo(x+dx*(r+3),y+dy*(r+3));}
      c.stroke();
      if(age<4)c.fillRect(x-.65,y-.65,1.3,1.3);
    }
    c.restore();
  }
}
