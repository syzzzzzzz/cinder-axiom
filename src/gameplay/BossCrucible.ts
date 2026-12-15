import { abyssBossNames, coronaState, validateCorona, type Corona } from './bosses/AbyssBossVariants';
import { stepCorona, crack, focusFlux, drawCorona } from './bosses/FissionCorona';
import type { Shot } from './ShotPool';
import { drawLaws, intercept, lawHint, lawState, stepLaws, type LawState } from './bosses/TrueEndingPhase';
import { local } from '../lore/ClueChainRegistry';
import { drawBossBody } from './BossSprites';
import { emitDiscovery } from '../progression/DiscoverySignals';
import * as M from '../core/materials';
import type { SimulationEngine } from '../core/SimulationEngine';
import type { LightField } from '../render/LightField';
import { CrucibleAnchor } from './CrucibleAnchor';
import { CrucibleArtillery, type BossView } from './CrucibleArtillery';
import type { SpellTarget } from './WandCatalog';
import type { Player } from './Player';
import type { Enemies } from './Enemies';
import type { Enemy } from './EnemyBody';
import { enemyLineOfSight } from './EnemyTerrain';

const R = 38, IM = Math.PI * 2;
const phaseNames = ['护壳剥离', '断链重创', '过载核心', '炉心已熄灭'];
/** One update per fixed simulation tick; never advanced by draw or wall time. */
export class BossCrucible {
  readonly maxHp = 1200;
  reconstructionEligible = false;
  reconstruction?: LawState;
  readonly shellMax = 300;
  hp = 1200;
  shellHp = 300;
  readonly x = 800;
  y = 520;
  readonly radius = R;
  readonly anchors: CrucibleAnchor[];
  core!: SpellTarget;
  targets!: SpellTarget[];
  readonly events = { quenches:0, chainsBroken:0, slams:0, volleys:0, spawns:0, heatPulses:0, defeats:0 };
  stunTicks = 0;
  overloadTicks = 0;
  telegraphTicks = 0;
  falling = false;
  onCue?: (cue:'charge'|'break'|'chain'|'slam'|'death', x?:number, y?:number)=>void;
  onDefeated?: ()=>void;
  private tick = 0;
  private combatClock = 0;
  private addClock = 0;
  private attackInterval = 192;
  private aimX = 800;
  private aimY = 520;
  private vy = 0;
  private landed = false;
  private ownBlast = false;
  private coldCount = 0;
  private wetTicks = 0;
  private brittleTicks = 0;
  private tilt = 0;
  private supports: Enemy[] = [];
  private artillery = new CrucibleArtillery();
  declare corona?: Corona;
  get variantId() { return this.corona ? 'crucible_fission_corona' as const : undefined; }
  constructor(readonly sim:SimulationEngine, fission = false) {
    if (fission) this.corona = coronaState();
    this.anchors = [680,800,920].map(x=>new CrucibleAnchor(sim,x,()=>this.sever(x)));
    this.bindTargets();
  }
  bindTargets() {
    if (this.corona !== undefined) validateCorona(this.corona);
    for (const a of this.anchors) a.bindSever(() => this.sever(a.anchorX));
    const b=this;
    this.core={
      combatant:true, get hp(){return b.hp+b.shellHp;},
      get x(){ return b.x-R; }, get y(){ return b.y-R; },
      width:R*2+1,height:R*2+1,
      get wet(){ return b.wetTicks>0 ? 75 : 0; },
      get dead(){ return b.dead; },
      onFlux: (x,y,rate) => {
        if (b.corona && b.phase === 3 && Math.hypot(x-b.x,y-b.y) < 95) focusFlux(b.corona,rate);
      },
      containsPoint:(x,y)=> (x-b.x)**2+(y-b.y)**2 <= R*R,
      hurt:(amount,source,p)=>b.damage(amount,source,p),
    };
    this.targets=[this.core,...this.anchors];
  }
  get phase():1|2|3|4 { return this.dead||this.reconstruction?4:this.shellHp>0?1:this.hp>450?2:3; }
  get dead(){ return this.hp<=0; }

  private strip(n:number) {
    if(this.shellHp<=0 || n<=0) return;
    this.shellHp=Math.max(0,this.shellHp-n);
    if(this.shellHp>0) return;
    this.stunTicks=120;
    this.telegraphTicks=0; this.combatClock=0;
    this.onCue?.('break');
    if(this.events.chainsBroken) this.hp=Math.max(0,this.hp-60*this.events.chainsBroken);
    if(this.events.chainsBroken===3) { this.falling=true; emitDiscovery(this.sim.world,'D08'); }
  }
  private damage(n:number, source:string,p?:string) {
    if(this.dead || !(n>0) || !Number.isFinite(n)) return;
    if (this.reconstruction && intercept(this.reconstruction, source, p)) return;
    const carrier=p??source;
    if(carrier==='CRYO_JET'){this.brittleTicks=270;this.wetTicks=90;}
    const acid=carrier==='ACID_FLASK' || source==='腐蚀';
    if(this.shellHp>0) { this.strip(n*(acid?2.2:0.2)); return; }
    const physical=carrier==='FIREBALL' || source==='环境碎片' || source==='环境爆燃' || source==='环境断链';
    this.hp=Math.max(0,this.hp - n*(this.overloadTicks>0?1.8:1)*(physical && this.brittleTicks>0?2:1));
    if(this.dead) this.defeat();
  }
  private sever(x:number) {
    if(this.dead) return;
    if (this.reconstruction) { this.reconstruction.fractured = true; return; }
    this.events.chainsBroken++;
    this.onCue?.('chain',x,this.y);
    this.tilt+=(800-x)/1300;
    if(this.shellHp>0) return; // Store early cuts; apply their mechanical load once the shell is gone.
    if(this.events.chainsBroken===3) emitDiscovery(this.sim.world,'D08');
    this.hp=Math.max(0,this.hp-60);
    if(this.dead) { this.defeat(); return; }
    if(this.events.chainsBroken===3) { this.falling=true; this.telegraphTicks=0; }
    else {this.y+=10; for(const a of this.anchors) a.sag(10); }
  }
  blast(x:number,y:number,radius:number,strength:number) {
    if(this.dead || this.ownBlast || ![x,y,radius,strength].every(Number.isFinite)) return;
    for(const a of this.anchors) a.blast(x,y,radius,strength);
    if(Math.hypot(this.x-x,this.y-y)<=radius+R) this.damage(strength,'环境爆燃');
  }
  private cell(x:number,y:number) { return this.sim.world.mat[Math.floor(x)+Math.floor(y)*this.sim.world.width]; }
  private land() {
    this.falling=false; this.landed=true; this.events.slams++;
    this.ownBlast=true;
    try {this.sim.explodeFromSpell(this.x,Math.round(this.y+R),25,2.2);}
    finally {this.ownBlast=false;}
    this.hp=Math.max(0,this.hp-180);
    this.overloadTicks=this.stunTicks=300;
    this.telegraphTicks=this.combatClock=0;
    this.onCue?.('slam');
    if(this.dead) this.defeat();
  }
  private fall() {
    this.vy+=420/3600;
    const bottom=this.sim.world.height-1-R, next=Math.min(bottom,this.y+this.vy);
    // Resolve against real floor pixels, not fixture ids; ignore fluids and smoke.
    for(let yy=Math.ceil(this.y+R);yy<=next+R;yy++) {
      const m=this.cell(this.x,yy);
      if(m!==M.AIR && M.phase[m]===M.SOLID) {this.y=yy-R;this.land();return;}
    }
    this.y=next;
    if(next===bottom) this.land();
  }
  private contact() {
    const s=this.sim,w=s.world,cy=Math.round(this.y);
    let acid=false, burning=false, shock=false, thermite=false;
    // A cell cannot score twice: every quenched water/gel pixel becomes actual rising steam.
    for(let dy=-R;dy<=R;dy++){
      const edge=Math.floor(Math.sqrt(R*R-dy*dy));
      for(let dx=-edge;dx<=edge;dx++) {
        const x=this.x+dx,y=cy+dy,i=x+y*w.width,m=w.mat[i];
        if(m===M.WATER || m===M.CRYO_GEL){
          this.wetTicks=90; shock ||= !!(w.flags[i]&M.ELECTRIC);
          if(m===M.CRYO_GEL) this.brittleTicks=270;
          if(this.shellHp>0){
            s.brush(x,y,0,M.STEAM); w.temp[i]=115;
            if(++this.coldCount===10){
              this.coldCount=0; this.events.quenches++; this.strip(35);
              s.airflow.wake(x,y,dx/38,-2.5);
            }
          }
        }
        acid ||= m===M.ACID; burning ||= m===M.STICKY_TAR && !!(w.flags[i]&M.BURNING);
        thermite ||= m===M.THERMITE && w.temp[i]>=650;
      }
    }
    if(this.tick%12===0){
      if(acid) this.damage(6,'腐蚀');
      if(shock) this.damage(12,'电击');
      if(thermite) this.damage(13,'熔穿');
      if(burning) this.damage(4,'火焰');
      if(s.atmosphere.inFlash(this.x-R,cy-R,R*2,R*2)) this.damage(16,'环境爆燃');
    }
  }
  private heat() {
    const s=this.sim,w=s.world,cy=Math.round(this.y);
    for(let dy=-66;dy<=66;dy+=3) for(let dx=-66;dx<=66;dx+=3) {
      const d=Math.hypot(dx,dy);
      if(d>66) continue;
      const x=this.x+dx,y=cy+dy,i=x+y*w.width;
      w.temp[i]=Math.min(1400,w.temp[i]+Math.ceil(55*(1-d/80)));
      s.dirty.paint(x,y);
    }
    s.thermal.active.rect(this.x-66,cy-66,this.x+66,cy+66); this.events.heatPulses++;
  }
  private summon(enemies:Enemies) {
    this.supports=this.supports.filter(e=>!e.dead);
    const n=Math.min(3-this.supports.length,1+(this.events.spawns%2===0?1:0));
    for(let k=0;k<n;k++){
      const sign=(this.events.spawns%2===0?-1:1);
      for(let h=0;h<8;h++) {
        const x=this.x+sign*(212+h*10), y=744-h*12;
        // Only the very first reinforcement carries the paired traits; never farm elite waves.
        if(!enemies.spawnOne(this.sim,k?'OIL_SLIME':'FIRE_WISP',x,y,this.events.spawns===0)) continue;
        const e=enemies.targets.at(-1);
        if(e){ this.supports.push(e); this.events.spawns++; }
        break;
      }
    }
  }
  private visible(p:Player, view?:BossView) {
    return !p.dead && (!view || (this.x+R>=view.x && this.x-R<view.x+view.width &&
      this.y+R>=view.y && this.y-R<view.y+view.height)) &&
      enemyLineOfSight(this.sim,this.x,this.y,p.x+p.width/2,p.y+p.height/2);
  }
  private fight(p:Player,view?:BossView) {
    const tracking=this.visible(p,view);
    if(!tracking){this.telegraphTicks=0;this.combatClock=0;return;}
    this.attackInterval=this.phase===1?192:this.phase===2?156:132;
    this.combatClock++;
    if(this.combatClock===this.attackInterval-42){
      this.telegraphTicks=42; this.aimX=p.x+p.width/2; this.aimY=p.y+p.height/2;
      this.onCue?.('charge');
    }else if(this.telegraphTicks>0) this.telegraphTicks--;
    if(this.combatClock<this.attackInterval) return;
    this.combatClock=0; this.telegraphTicks=0;
    if(this.phase!==1) this.sim.airflow.impulse(this.x,this.y,78,8);
    this.artillery.fire(this.x,this.y,this.aimX,this.aimY,this.shellHp>0);
    this.events.volleys++;
  }
  step(p:Player,enemies:Enemies,view?:BossView,shots:readonly Shot[] = []) {
    if(this.dead) return;
    this.tick++;
    this.wetTicks=Math.max(0,this.wetTicks-1);this.brittleTicks=Math.max(0,this.brittleTicks-1);
    this.overloadTicks=Math.max(0,this.overloadTicks-1);this.stunTicks=Math.max(0,this.stunTicks-1);
    if (this.reconstruction) {
      for (const a of this.anchors) a.step(this.tick);
      stepLaws(this.reconstruction, this.sim, this.x, Math.round(this.y), p);
      this.telegraphTicks = this.reconstruction.charge;
      this.artillery.step(this.sim, p);
      return;
    }
    const broken=this.events.chainsBroken;
    for(const a of this.anchors) a.step(this.tick);
    if(this.dead) return;
    this.contact(); if(this.dead) return;
    if(this.falling) this.fall();
    if (this.reconstruction) return;
    if(this.phase===3) {
      if (this.corona && !this.dead) {
        const c = this.corona, y = Math.round(this.y);
        stepCorona(this.sim,p,shots,this.x,y,c);
        if (c.age%210 === 1) this.onCue?.('charge');
        if (c.age%210 === 55) this.onCue?.('slam',this.x,y);
        if (crack(this.sim,this.x,y,c)) {
          this.stunTicks = 60;
          this.onCue?.('break');
          this.damage(240,'环境热冲击');
          if (this.dead) return;
        }
      }
      if(this.tick%20===0) this.heat();
      if(++this.addClock>=720){ this.addClock=0; this.summon(enemies); }
    }
    if(!this.stunTicks && !this.falling && !this.dead && broken===this.events.chainsBroken) this.fight(p,view);
    this.artillery.step(this.sim,p);
  }
  private defeat() {
    if(this.events.defeats) return;
    if (this.reconstructionEligible && !this.reconstruction) {
      this.hp = 360;
      this.falling = false;
      this.stunTicks = this.overloadTicks = this.telegraphTicks = 0;
      this.artillery.clear();
      this.reconstruction = lawState();
      return;
    }
    emitDiscovery(this.sim.world,'D09');
    this.events.defeats++; this.telegraphTicks=0;
    this.artillery.clear();
    const s=this.sim;
    this.ownBlast=true;
    try {s.explodeFromSpell(this.x,Math.round(this.y),22,2.4);}
    finally {this.ownBlast=false;}
    if(!this.onDefeated)for(let n=0;n<32;n++){
      const a=n*IM/32,x=this.x+Math.round(Math.cos(a)*19),y=Math.round(this.y+Math.sin(a)*19);
      if(this.cell(x,y)!==M.AIR) continue;
      s.brush(x,y,0,M.CRYSTAL);
      s.particles.lift(x+y*s.world.width,Math.cos(a)*2.7,Math.sin(a)*2.7-2);
    }
    this.onCue?.('death'); this.onDefeated?.();
  }
  light(f:LightField) {
    if(this.dead) return;
    const y=Math.round(this.y), pulse=this.telegraphTicks>0?42:0;
    f.emit(this.x,y,213+pulse,55-pulse,21);
    for(const side of [-1,1]) f.emit(this.x+29*side,y-8,146+pulse,47,34);
    this.artillery.light(f);
  }
  draw(c:CanvasRenderingContext2D,ox=0,oy=0) {
    if(this.dead) return;
    c.save();c.translate(this.x-ox,this.y-oy);c.rotate(this.tilt+(this.falling?Math.sin(this.tick/7)*0.04:0));
    drawBossBody(c, this, this.tick, false);
    if (this.corona && this.phase === 3) drawCorona(c,this.corona);
    if (this.reconstruction) drawLaws(c, this.reconstruction);
    if(this.telegraphTicks) {
      const a=Math.atan2(this.aimY-this.y,this.aimX-this.x)-this.tilt;
      const len=40+Math.floor((42-this.telegraphTicks)/4);
      c.fillStyle=this.telegraphTicks%8<4?'#ff392a':'#ff9770';
      for(let j=44;j<len+12;j+=4) c.fillRect(Math.cos(a)*j|0,Math.sin(a)*j|0,3,2);
    }
    c.restore(); c.save(); c.translate(-ox,-oy); this.artillery.draw(c); c.restore();
  }
  snapshot() {
    const variant = this.variantId, law = !this.dead && this.reconstruction;
    const hint = this.corona?.exposed ? '回流成功 · 趁热急冷' : '磁约束吸入铁屑 · 交变磁通引导熔金回流';
    return {...(variant ? {variantId:variant,name:abyssBossNames[variant],corona:{...this.corona},
      hint:this.phase===3 ? hint : undefined} : {}),
      ...(law ? { hint: lawHint(law) } : {}), hp:this.hp,maxHp:law ? 360 : 1200,
      shellHp:this.shellHp,shellMax:300,x:this.x,y:this.y,phase:this.phase,
      phaseText:law ? local('法则重构','Law rewrite') : phaseNames[this.phase-1],
      dead:this.dead,anchors:this.anchors.map(a=>a.snapshot()),
      stunTicks:this.stunTicks,overloadTicks:this.overloadTicks,telegraphTicks:this.telegraphTicks,falling:this.falling,
      landed:this.landed,adds:this.supports.filter(e=>!e.dead).length,shots:this.artillery.count,
      events:{...this.events}};
  }
}
