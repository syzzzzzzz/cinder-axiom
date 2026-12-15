import type { SimulationEngine } from '../../core/SimulationEngine';
import type { LightField } from '../../render/LightField';
import * as M from '../../core/materials';
import type { Player } from '../Player';
import type { SpellTarget } from '../Wands';
import type { BossCrucible } from '../BossCrucible';
import { abyssBossNames } from './AbyssBossVariants';
import { term } from '../../i18n/messages';

const wet = (m:number) => m === M.WATER || m === M.BRINE;
const nozzle = [576,1024];
const weights = [733,847];
export class PascalHydroTitan {
  readonly variantId = 'pascal_hydro_titan';
  readonly name = abyssBossNames.pascal_hydro_titan;
  readonly maxHp = 960;
  hp = this.maxHp;
  readonly x = 800;
  y = 674;
  pressure = 0;
  head = 0;
  age = 0;
  sealed = false;
  drains = 0;
  frozen = 0;
  shorted = 0;
  stunTicks = 0;
  stroke = 0;
  fall = [-1,-1];
  readonly events = { floods:0, hammers:0, jets:0, shorts:0, impacts:0, implosions:0 };
  onCue?: BossCrucible['onCue'];
  onDefeated?: () => void;
  core!: SpellTarget;
  targets!: SpellTarget[];
  constructor(private sim: SimulationEngine) { this.bindTargets(); }
  get dead() { return this.hp <= 0; }
  get phase() { return this.dead ? 4 : this.hp < 288 ? 3 : this.hp <= 624 ? 2 : 1; }
  get windup() { return this.age % 150; }
  bindTargets() {
    const b=this;
    this.core = { combatant:true, x:762, get y(){return b.y-36;}, width:76,height:72,wet:1,
      get hp(){return b.hp;}, get dead(){return b.dead;},hurt:n=>b.damage(n) };
    this.targets=[this.core];
  }
  damage(n:number, bypass=false) {
    if (this.dead || !Number.isFinite(n) || n<=0) return;
    const exposed=this.stunTicks || this.shorted || this.drains || this.frozen || this.phase===3;
    this.hp=Math.max(0,this.hp-Math.ceil(n*(bypass?1:exposed?1.25:.54)));
    if(this.dead){ this.onCue?.('death'); this.onDefeated?.(); }
  }
  blast(x:number,y:number,r:number,strength:number) {
    if(Math.hypot(x-this.x,y-this.y)<=38+r) this.damage(strength);
  }
  private sample() {
    const w=this.sim.world;
    let total=0, short=false;
    for(let x=600;x<1004;x+=8) {
      for(let y=879;y>=700;y--) {
        const i=y*w.width+x;
        if(!wet(w.mat[i])) continue;
        total++;
        if(w.flags[i]&M.ELECTRIC) short=true;
      }
    }
    this.head=Math.round(total/51);
    if(short && !this.shorted) {
      this.shorted=150;
      this.stunTicks=90;
      this.events.shorts++;
      this.damage(56,true);
    }
    for(const side of [0,1]) {
      const x=nozzle[side], bit=1<<side, i=586*w.width+x;
      if(!(this.frozen&bit) && (w.temp[i]<-4 || w.mat[i]===M.ICE ||
          w.mat[i]===M.CRYO_GEL || w.mat[i-w.width*4]===M.CRYO_GEL)) {
        this.frozen|=bit;
        this.sim.brush(x,586,5,M.ICE);
        this.damage(72,true);
      }
      const gate=side?1005:593;
      for(let y=856;y<879;y++) if(w.mat[y*w.width+gate]!==M.GLASS) this.drains|=bit;
      if(this.drains&bit) {
        // Discharge into the lower drain, never overwrite the player's structure.
        for(let j=0;j<18;j++) {
          const dx=side ? 1003-j : 596+j;
          for(let dy=879;dy>=810;dy--) if(wet(w.mat[dy*w.width+dx])) {
            w.set(dx,dy,M.AIR,true); break;
          }
        }
      }
    }
    if(!this.sealed && this.phase===2) {
      this.sealed=true;
      for(let x=790;x<810;x++) for(let y=374;y<384;y++) w.set(x,y,M.METAL,true);
    }
    const closed=this.phase===2 && w.mat[381*w.width+800]===M.METAL;
    const limit=closed ? 155 : 100;
    const feed=this.frozen===3 ? 0 : this.frozen ? .5 : 1;
    this.pressure=this.shorted ? 0 : Math.min(limit,Math.round(this.head*feed*
      (closed?2.3:1.2)/(1+(this.drains&1)+(this.drains>>1))));
    this.y=696-Math.min(65,this.head>>1);
  }
  private counterweights() {
    const w=this.sim.world;
    for(let side=0;side<2;side++) {
      const x=weights[side];
      if(this.fall[side]===-2) continue;
      if(this.fall[side]<0) {
        let cut=false;
        for(let y=385;y<446;y++) if(w.mat[y*w.width+x+9]!==M.WOOD) {cut=true;break;}
        if(!cut) continue;
        this.fall[side]=446;
        for(let j=0;j<24;j++) for(let k=0;k<20;k++) {
          if(w.mat[(446+j)*w.width+x+k]===M.STONE) w.set(x+k,446+j,M.AIR,true);
        }
      }
      const y=this.fall[side]+=Math.min(9,1+Math.sqrt((this.fall[side]-446)*.36));
      if(y+24>=this.y-24) {
        this.fall[side]=-2;
        this.stunTicks=124; this.events.impacts++;
        this.damage(212,true); this.onCue?.('chain',x,y);
      }
    }
  }
  step(p:Player) {
    if(this.dead) return;
    this.age++;
    if(this.stunTicks) this.stunTicks--;
    if(this.shorted) this.shorted--;
    if(this.age%4===1) this.sample();
    this.counterweights();
    if(this.dead || this.stunTicks) return;
    const s=this.sim, phase=this.phase, t=this.windup, dx=p.x+3-800, dy=p.y+6-this.y;
    if(phase<3 && this.age%6===0) for(const [i,x] of nozzle.entries()) {
      if(this.frozen&(1<<i)) continue;
      s.brush(x+(i?-36:36),598,3,M.WATER);
      this.events.floods++;
    }
    if(t===95) this.onCue?.('charge',800,this.y);
    const power=this.pressure/100;
    this.stroke=Math.round((t<114?0:Math.sin((t-114)*Math.PI/36))*145*power);
    if(phase===3) {
      if(t<90) {
        if(Math.hypot(dx,dy)<260) {p.vx-=Math.sign(dx)*.26;p.vy-=Math.sign(dy)*.12;}
        const a=s.particles;
        for(let i=0;i<a.count;i++) {
          const k=a.active[i];
          a.vx[k]+=(800-a.x[k])*.001;
          a.vy[k]+=(this.y-a.y[k])*.001;
        }
      } else if(t===114) {
        this.events.implosions++; this.onCue?.('slam',800,this.y);
        if(Math.hypot(dx,dy)<190){p.vx+=Math.sign(dx)*6;p.vy-=3;p.hurt(17,this.name);}
        s.brush(800,this.y,9,M.STEAM);
      }
      return;
    }
    if(t===127 && power>.15){
      this.events.hammers++; this.onCue?.('slam',800,this.y);
      if(Math.abs(dx)<80+this.stroke && Math.abs(dy)<27) {
        p.vx+=Math.sign(dx)*power*5; p.hurt(Math.ceil(18*power),this.name);
      }
    }
    if(t>=105 && t<144 && power>.12) {
      const x=800+((this.age/150|0)%2?-1:1)*(t-104)*6, y=this.y+45;
      s.brush(x,y,2,phase===1?M.WATER:t%3?M.BRINE:M.OIL);
      if(Math.abs(p.x-x)<9 && Math.abs(p.y-y)<16) p.hurt(9,this.name);
      this.events.jets++;
      if(phase===2 && t%7===0) s.brush(x,490,3,M.SAND);
    }
  }
  snapshot() {
    const phase=this.phase;
    return {name:this.name,variantId:this.variantId,phase,hp:this.hp,maxHp:this.maxHp,dead:this.dead,x:800,y:this.y,
      shellHp:this.pressure,shellMax:155,falling:false,stunTicks:this.stunTicks,overloadTicks:0,
      telegraphTicks:this.windup>=95 && this.windup<114 ? 114-this.windup : 0,
      anchors:this.fall.map(y=>({broken:y===-2})),events:{...this.events},head:this.head,
      phaseText:term(['蓄压','超压','负压','泄压'][phase-1]),
      hint:term(phase===3?'远离吸入口，爆震后反击':'破底阀、冻水管或切断悬柱')};
  }
  light(f:LightField) { if(!this.dead) f.emit(800,this.y,45,208,255); }
  draw(c:CanvasRenderingContext2D) {
    if(this.dead) return;
    const wire=this.shorted?'#ffb579':'#68ded4',warn=this.windup>94&&this.windup<144;
    const plate=(color:string,x:number,y:number,w:number,h:number)=>{
      c.fillStyle=color;c.fillRect(x,y,w,h);
    };
    const dial=(r:number,fill:string)=>{
      c.fillStyle=fill;c.beginPath();c.arc(0,0,r,0,Math.PI*2);c.fill();
    };
    c.save();c.translate(800,this.y);
    for(const dir of [-1,1]){
      c.save();c.scale(dir,1);
      const offset=this.stroke,lift=Math.round(16*Math.sin(this.age*.04)),end=80+offset,mid=54+offset*.5;
      for(const [width,color] of [[15,'#0c1826'],[11,'#667e88'],[5,'#243e4c'],[1,wire]] as const){
        c.lineWidth=width;c.strokeStyle=color;
        c.beginPath();c.moveTo(21,0);c.lineTo(mid,lift);c.lineTo(end,0);c.stroke();
      }
      c.save();c.translate(mid,lift);dial(10,'#9a613a');dial(7,'#11232e');dial(4,wire);c.restore();
      for(const side of [-1,1]){
        c.strokeStyle='#97603f';c.lineWidth=2;
        c.beginPath();c.moveTo(23,side*21);c.quadraticCurveTo(mid,side*36+lift,end,side*11);c.stroke();
      }
      plate('#1d3443',end-4,-22,15,44);plate('#d6904d',end,-24,10,48);
      for(let k=-20;k<=20;k+=5)plate(k%10?'#7b483a':'#f3c375',end,k,9,2);
      plate(warn?'#ff7141':'#cfb784',end+10,-17,3,34);
      plate('#1f4352',15,-33,23,66);plate('#132433',19,-26,15,52);
      plate(wire,20,25-Math.max(5,this.pressure/3),13,Math.max(5,this.pressure/3));
      for(let k=-24;k<=24;k+=6) plate('#90b6aa',30,k,5,1);
      for(const k of [-33,27]){
        plate('#c28246',12,k,29,6);plate('#f2cc90',14,k+1,24,1);
        for(const a of [16,35]) plate('#573727',a,k+2,3,3);
      }
      c.restore();
    }
    dial(26,'#101b28');dial(24,'#bd8151');dial(21,'#485562');dial(18,'#111f2c');
    for(let k=0;k<16;k++){
      c.rotate(Math.PI/8);plate(k%2?'#a26647':'#f7d499',-1,-24,2,3);
      if(k<1+this.pressure/10) plate(wire,-1,-17,2,4);
    }
    dial(11,warn?'#ff8655':wire);dial(7,'#254657');dial(4,'#fff2c7');
    c.fillStyle='#ab8760';
    for(const [side,y] of this.fall.entries()) if(y>=0) c.fillRect(weights[side]-800,y-this.y,20,24);
    c.restore();
  }
}
