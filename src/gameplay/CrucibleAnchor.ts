import type { SimulationEngine } from '../core/SimulationEngine';
import * as M from '../core/materials';
import type { SpellTarget } from './WandCatalog';

const TOP = 336, END = 494;
export class CrucibleAnchor implements SpellTarget {
  hp = 120;
  readonly maxHp = 120;
  readonly y = TOP;
  height = END - TOP + 1;
  readonly wet = 0;
  readonly x: number;
  readonly width: number;
  private readonly track: Int16Array;
  constructor(private sim: SimulationEngine, readonly anchorX: number, private sever: () => void) {
    const foot = 800 + Math.sign(anchorX - 800)*24;
    this.x = Math.min(foot, anchorX) - 2;
    this.width = Math.abs(anchorX - foot) + 5;
    this.track = new Int16Array(this.height+24);
    for (let j = 0; j < this.height; j++) {
      const cx = Math.round(anchorX + (foot-anchorX)*j/(this.height-1));
      this.track[j] = cx;
      if (j%6===3) continue; // Open links transmit liquid; a second missing row genuinely severs the chain.
      for (let k=-1;k<=1;k++) sim.brush(cx+k,TOP+j,0,M.METAL);
    }
  }
  bindSever(callback: () => void) { this.sever = callback; }
  sag(pixels:number) {
    if(this.dead) return;
    const cx=this.track[this.height-1];
    for(let n=0;n<pixels && this.height<this.track.length;n++){
      const j=this.height++;
      this.track[j]=cx;
      if(j%6!==3) for(let k=-1;k<=1;k++) this.sim.brush(cx+k,TOP+j,0,M.METAL);
    }
  }
  get dead() { return this.hp <= 0; }
  get broken() { return this.dead; }
  containsPoint(x: number,y: number) {
    const j = Math.floor(y)-TOP;
    return !this.dead && j >= 0 && j < this.height && Math.abs(x-this.track[j]) <= 2;
  }
  hurt(n: number, source: string, p?: string) {
    if (this.dead || !(n>0) || !Number.isFinite(n)) return;
    const material = p ?? source;
    const factor = material === 'THERMITE_LANCE' || material === 'ACID_FLASK' ? 2 : 1;
    this.hp = Math.max(0,this.hp-n*factor);
    if (!this.dead) return;
    for (let j=0;j<this.height;j++) for(let k=-1;k<=1;k++) {
      const x=this.track[j]+k,y=TOP+j,i=x+y*this.sim.world.width;
      if(this.sim.world.mat[i] === M.METAL) this.sim.brush(x,y,0,M.AIR);
    }
    this.sever();
  }
  blast(x: number, y: number, radius: number, strength: number) {
    if (this.dead) return;
    for (let j=Math.max(0,Math.floor(y-radius-TOP));j<=Math.min(this.height-1,Math.ceil(y+radius-TOP));j++) {
      if (Math.hypot(this.track[j]-x,y-TOP-j)>radius+1) continue;
      this.hurt(strength,'环境爆燃');
      return;
    }
  }
  step(tick: number) {
    if (this.dead) return;
    const w = this.sim.world;
    let gap=0, acid=false, melt=false;
    for (let j=1;j<this.height-1;j++) {
      const i=this.track[j]+(TOP+j)*w.width;
      gap = (w.mat[i]!==M.METAL && w.mat[i-1]!==M.METAL && w.mat[i+1]!==M.METAL) ? gap+1 : 0;
      if (gap>=2) { this.hurt(this.hp,'断链'); return; }
      if ((j+tick)%3) continue;
      for (let k=-2;k<=2;k++) {
        acid ||= w.mat[i+k]===M.ACID;
        melt ||= (w.mat[i+k]===M.THERMITE && w.temp[i+k]>=650) || w.temp[i+k]>1550;
      }
    }
    if(acid || melt) this.hurt(melt ? 3.5 : 1.5, melt ? '熔穿' : '腐蚀');
  }
  snapshot() { return { x:this.anchorX, y:TOP, hp:this.hp, maxHp:120, broken:this.broken }; }
}
