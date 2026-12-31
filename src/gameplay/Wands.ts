import { earnedProgram } from './meta/CombatWitness';
import { rigStats } from './ModularWeapons';
import { tunedDischarge, rigContact, contactHeat } from './RigPhysics';
import { RIG_CAPACITY, rigCharge, recoverSlots, loadRigPacket } from './RigEnergy';
import type { FieldResult } from './WandFieldSpells';
import { FOUNDATION } from '../core/TerrainHardness';
import { saveRuntime,loadRuntime,type WandRuntime } from './WandRuntime';
import { releaseCombatFlux } from './CombatInduction';
import { affixDamage, affixImpact, type WandAffix } from './WandAffixes';
import { ShotPool, type Shot } from './ShotPool';
import { WandGlowPool } from './WandGlowPool';
import { group, targetAt, type Targets } from './SpellContact';
import { creditInteraction, emitDiscovery } from '../progression/DiscoverySignals';
import { ArchetypeSpells, type RoleTicket } from './ArchetypeSpells';
import { WandFrames } from './WandFrames';
import { reserveInfusion, releaseInfusion, type ReservedInfusion } from './AlchemyAnvil';
import { conductiveArc } from './ConductiveArc';
import { isElement, elementImpact, heatMud, tracePrism, type PrismRay } from './ElementSpells';
import { castCost, crystalBend, smokeLoss, thawFace, oilPrimer, type WandOwner } from './WandChains';
import type { SimulationEngine } from '../core/SimulationEngine';
import { ICE, CRYSTAL, AIR, GAS, phase, conducts, STONE, ROCK, WOOD, WATER, MUD, OIL, ACID, SPARK, FIRE
} from '../core/materials';
import { WandPrograms } from './WandProgram';
import { defaults, spells, wandSpread,
  type Projectile, type Modifier, type SpellTarget } from './WandCatalog';
export { MODIFIERS, PROJECTILES, MODIFIER_NAMES, PROJECTILE_NAMES, type Modifier, type Projectile,
  type SpellTarget, type WandSlot } from './WandCatalog';
import { arcCells, boltContact, isBolt } from './AscensionPowers';
import { beginRecovery, volleyAngle } from './WandVolley';
const valid = (s: SimulationEngine, x: number, y: number) =>
  x >= 0 && x < s.world.width && y >= 0 && y < s.world.height;
export class Wands extends WandFrames {
  private readonly roles=new ArchetypeSpells();
  lastPrismRays: PrismRay[] = [];
  lastField?: FieldResult;
  onFixture?: Wands['onRigContact'];
  onRigContact?: (x: number, y: number, rig: import('./ModularWeapons').Rig) => void;
  private emission = 0;
  private activeWorld?: SimulationEngine['world'];
  readonly programs=new WandPrograms();
  get nextSlotIndex() {
    if (!this.slots[this.selected].cooldown) return 0;
    return this.emission > 0 ? 1 : 2;
  }
  onNotice?: (text: 'NO MANA' | 'WET CRIT!' | '电容蓄能中', x: number, y: number) => void;
  owner?: WandOwner;
  casts = 0;
  shots = 0;
  private seed = 37;
  private readonly shotPool = new ShotPool();
  get inFlight() { return this.moving as readonly Shot[]; }
  private readonly moving: Shot[] = [];
  private readonly rigField = { thermal: 0, electric: 0, water: 0, mist: 0 };
  private readonly fx = new WandGlowPool();
  private runtime(){
    return {moving:this.moving,slots:this.slots,carry:this.carry,roles:this.roles,programs:this.programs,fx:this.fx,
      lastPrismRays:this.lastPrismRays,selected:this.selected,shots:this.shots,casts:this.casts,rogue:this.rogue,
      emission:this.emission,seed:this.seed,shotPool:this.shotPool};
  }
  exportRuntime(targets:readonly SpellTarget[]=[]){return saveRuntime(this.runtime(),targets);}
  importRuntime(state:WandRuntime,targets:readonly SpellTarget[]=[],sim?:SimulationEngine){
    const d=loadRuntime(this.runtime(),state,targets,sim);
    this.slots=d.slots;this.selected=d.selected;this.shots=d.shots;this.casts=d.casts;this.rogue=d.rogue;
    this.lastPrismRays=d.rays;this.seed=d.seed;this.emission=d.emission;this.activeWorld=sim?.world;
  }
  reset() {
    this.programs.clear(); this.carry.clear();
    this.roles.reset(); this.lastPrismRays = []; this.lastField = undefined;
    this.emission = 0;
    this.tuning = { overclock:false, cores:0, glass: false, penetrate: false, cooling: 1, siphon: false };
    this.programs.damage = 1;
    this.programs.bonus = false;
    this.rogue = false;
    this.ascensions = [];
    this.slots = defaults();
    this.selected = this.casts = this.shots = 0;
    this.seed = 37;
    this.shotPool.clear(this.moving);
    this.fx.count = 0;
  }
  clearFlight() {
    this.programs.clear(); this.roles.reset(); this.lastPrismRays = [];
    for(const wand of this.carry.keys())if(!this.slots.some(slot=>slot===wand))this.carry.delete(wand);
    this.shotPool.clear(this.moving);
    this.fx.count = 0;
  }
  restock() {
    this.clearFlight();
    for (const a of this.slots) {
      if (a.rig) a.charge = RIG_CAPACITY;
      else a.mana = a.manaMax;
      a.cooldown = 0;
      a.remaining = a.burst;
    }
  }
  private random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }
  private light(x: number, y: number, r: number, g: number, b: number, life = 5) {
    x = Math.floor(x);
    y = Math.floor(y);
    if (x >= 0 && y >= 0) this.fx.add(x, y, r, g, b, life);
  }
  visitTrails(put:(x:number, y:number, vx:number, vy:number, ember?:boolean)=>void) {
    for (let i=0; i<Math.min(16, this.moving.length); i++) {
      const f = this.moving[i];
      put(f.x, f.y, f.vx, f.vy, isBolt(f.p) && f.m !== 'TRIGGER_LIGHTNING');
    }
    for(const f of this.programs.active)if(!f.held)put(f.x,f.y,f.vx,f.vy);
  }
  forEachGlow(fn: (x: number, y: number, r: number, g: number, b: number) => void) {
    this.fx.emit(fn);
    for(const f of this.programs.active)fn(Math.floor(f.x),Math.floor(f.y),132,241,255);
    for (const s of this.moving) {
      if (s.rig) {
        const c = rigStats(s.rig).rgb;
        fn(Math.floor(s.x), Math.floor(s.y), c >> 16, c >> 8 & 255, c & 255);
        continue;
      }
      const v = spells[s.p];
      fn(Math.floor(s.x), Math.floor(s.y), v[5], v[6], v[7]);
    }
  }
  private hit(t: SpellTarget, p: Projectile, m: Modifier, environment = '', power = spells[p][1],
    x?: number, y?: number, affix?: WandAffix, shot?: Shot) {
    if (t.dead) return;
    const crit = m === 'WET_CRIT' && t.wet > 15;
    const wetArc = p === 'CHAIN_LIGHTNING' && t.wet > 15 && t.combatant, hp = t.hp ?? 0;
    if (this.tuning.penetrate) power *= 1.35;
    const n = power * affixDamage(affix, t) * (this.rogue && !isElement(p) && !environment && !crit ? 0.64 : 1) *
      (crit ? 2.5 : 1) * (p === 'CHAIN_LIGHTNING' && t.wet > 15 ? 1.5 : 1);
    const source = environment || (crit ? 'WET_CRIT' : p);
    if (x !== undefined && y !== undefined && t.hitAt) t.hitAt(x,y,n,source,p,shot?.vx,shot?.vy);
    else t.hurt(n,source,p);
    if (wetArc && this.activeWorld && hp > (t.hp ?? hp)) emitDiscovery(this.activeWorld,'L07');
    if (crit) this.onNotice?.('WET CRIT!', t.x + t.width / 2, t.y);
    if (crit)
      for (let i = 0; i < 22; i++)
        this.light(
          t.x - 3 + this.random() * (t.width + 6),
          t.y - 3 + this.random() * (t.height + 6),
          64,
          175,
          255,
          11,
        );
  }
  private arc(sim: SimulationEngine,x: number,y: number,limit: number,t?: Targets,direct?: SpellTarget) {
    conductiveArc(sim,x,y,limit,group(t),direct,(a,b) => this.light(a,b,94,192,255,8),
      z => this.hit(z,'CHAIN_LIGHTNING','NONE','环境电弧'));
  }
  private contact(sim: SimulationEngine, s: Shot, x: number, y: number, px: number, py: number, t?: Targets) {
    if (!s.rig) return;
    creditInteraction(sim.world, x, y);
    this.lastField = rigContact(sim, s, x, y, px, py, group(t), s.rig);
    this.onFixture?.(x, y, s.rig);
    this.onRigContact?.(x, y, s.rig);
    if (s.rig.COUPLER === 'delay') this.roles.scheduleValve(sim, px, py);
    const c = rigStats(s.rig).rgb;
    this.light(x, y, c >> 16, c >> 8 & 255, c & 255, 9);
  }
  private impact(sim: SimulationEngine, s: Shot, x: number, y: number,
    prevX: number, prevY: number, t?: Targets) {
    if (!s.rig) creditInteraction(sim.world, x, y);
    this.roles.impact(sim,s.role,prevX,prevY,s.vx,s.vy);
    releaseInfusion(s.infusion, sim, prevX, prevY, s.vx, s.vy);
    const direct = targetAt(t, x, y);
    if (!direct || !s.pierced.has(direct)) boltContact(this.ascensions, sim, s, x, y, direct);
    if (direct && !s.sprayHits?.has(direct) && !s.pierced.has(direct)) {
      if (s.rig) direct.onRigImpact?.(s.rig);
      this.hit(direct, s.p, s.m, '', spells[s.p][1] * (s.rigPower ?? 1), x, y, s.affix, s);
      if (direct.dead && s.affix === 'FLUX_WAKE') releaseCombatFlux(sim,x,y,group(t),direct);
      s.sprayHits?.add(direct);
    }
    if (s.rig) {
      this.contact(sim, s, x, y, prevX, prevY, t);
      const circuit = this.ascensions.includes('circuit') && conducts(sim.world.mat[y * sim.world.width + x]);
      if (circuit) this.arc(sim, x, y, 192, t, direct);
      else if (s.rig.FIELD_MOD === 'electrode' && s.rig.COUPLER !== 'delay') {
        this.arc(sim, prevX, prevY, 125, t, direct);
      }
      return;
    }
    if (s.p === 'SPARK_BOLT') contactHeat(sim, x, y, prevX, prevY, 760);
    affixImpact(sim, s.affix, direct, x, y, prevX, prevY);
    if (isElement(s.p)) elementImpact(sim, s.p, prevX, prevY, s.vx, s.vy, direct);
    if (s.amp === 'RECOIL') {
      const d = Math.hypot(s.vx, s.vy) || 1;
      sim.airflow.impulse(x, y, 14, 5);
      if (direct?.vx !== undefined) direct.vx += 3 * s.vx / d;
      if (direct?.vy !== undefined) direct.vy += 3 * s.vy / d - 0.6;
    }
    const limit = arcCells(s, this.ascensions);
    // Charge the connected path before a fireball or overheat burst evaporates it.
    const earlyArc = limit > 0 && isBolt(s.p) && this.ascensions.includes('circuit') &&
      conducts(sim.world.mat[y * sim.world.width + x]);
    if (earlyArc) this.arc(sim, x, y, limit, t, direct);
    const oilReady = s.m === 'OIL_PRIMER' && oilPrimer(sim, x, y, direct?.stains?.oiled);
    if (s.p === 'FIREBALL' || s.amp === 'OVERHEAT' || oilReady) {
      const primed = s.m !== 'OIL_PRIMER' || oilReady;
      const radius = s.p !== 'FIREBALL' ? (oilReady ? 7 : 4) : !primed ? 5 : s.amp === 'OVERHEAT' ? 14 : 9;
      sim.markBreachSource(x, y, Math.ceil(radius * sim.explosions.radiusScale));
      thawFace(sim, x, y);
      sim.explodeFromSpell(x, y, radius, !primed ? 3 : s.amp === 'OVERHEAT' ? 10 : 7, 'combat', prevX, prevY);
      for (const z of group(t))
        if (
          z !== direct &&
          !z.dead &&
          Math.hypot(
            x - Math.max(z.x, Math.min(z.x + z.width, x)),
            y - Math.max(z.y, Math.min(z.y + z.height, y)),
          ) <= radius
        )
          this.hit(z, s.p, s.m, '环境爆燃');
    }
    if (s.p === 'OIL_FLASK' || s.p === 'ACID_FLASK' || s.p === 'WATER_FLASK') {
      for (let j = -3; j <= 3; j++)
        for (let k = -4; k <= 4; k++) {
          let a = prevX + k,
            b = prevY + j;
          if (k * k + j * j > 14 || !valid(sim, a, b)) continue;
          const cell = sim.world.mat[b * sim.world.width + a];
          if (cell === AIR || phase[cell] === GAS) {
            sim.brush(a, b, 0, s.p === 'OIL_FLASK' ? OIL : s.p === 'WATER_FLASK' ? WATER : ACID);
          }
        }
    }
    if (limit && !earlyArc) this.arc(sim, x, y, limit, t, direct);
    const v = spells[s.p];
    this.light(x, y, v[5], v[6], v[7], 9);
  }
  private trail(sim: SimulationEngine, s: Shot, x: number, y: number) {
    if (s.m === 'FLAME_TRAIL' && sim.world.mat[y * sim.world.width + x] === AIR) {
      sim.markBreachSource(x, y, 2);
      sim.brush(x, y, 0, FIRE);
    }
  }
  private ray(sim: SimulationEngine, s: Shot, t?: Targets) {
    const v = spells[s.p];
    let lastX = Math.floor(s.x),
      lastY = Math.floor(s.y);
    let reflected = false, inCrystal = false, spent = 0, cut = 0;
    const stockDrill = s.p === 'MINING_LASER' && s.rig && rigStats(s.rig).stock;
    for (let d = 1; d + spent <= v[4] * (s.amp === 'FOCUS' ? 1.8 : s.amp==='STABLE_FOCUS'?1.25:1); d += 0.5) {
      let x = Math.floor(s.x + s.vx * d),
        y = Math.floor(s.y + s.vy * d);
      if (!valid(sim, x, y)) break;
      if (x === lastX && y === lastY) continue;
      const cell = sim.world.mat[y * sim.world.width + x];
      this.light(x, y, v[5], v[6], v[7], 6);
      const lens = sim.world.crystalOptics && s.p === 'MINING_LASER';
      if (lens && inCrystal !== (cell === CRYSTAL)) {
        const faceX = x !== lastX && (y === lastY || Math.abs(s.vx) >= Math.abs(s.vy));
        if (crystalBend(s, faceX, !inCrystal)) inCrystal = !inCrystal;
        else { x = lastX; y = lastY; }
        s.x = x + 0.5 - s.vx * d;
        s.y = y + 0.5 - s.vy * d;
      }
      if (!lens && cell === CRYSTAL && sim.world.crystalOptics && !reflected) {
        reflected = true;
        if (sim.world.mat[lastY * sim.world.width + x] === CRYSTAL) s.vx *= -1;
        else s.vy *= -1;
        s.x = lastX - s.vx * d;
        s.y = lastY - s.vy * d;
        continue;
      }
      spent += smokeLoss(cell, s.amp);
      const hit = targetAt(t, x, y);
      if (hit && s.amp === 'FOCUS') {
        if (!s.pierced.has(hit)) this.hit(hit, s.p, s.m, '', spells[s.p][1] * (s.rigPower ?? 1), x, y, s.affix, s);
        s.pierced.add(hit);
      } else if (hit) {
        this.impact(sim, s, x, y, lastX, lastY, t);
        return;
      }
      if (s.p === 'MINING_LASER' && (sim.world.flags[y * sim.world.width + x] & FOUNDATION)) break;
      if (s.p === 'MINING_LASER' && cell === MUD) heatMud(sim,x,y);
      if (s.p === 'MINING_LASER' && (cell === ROCK || cell === WOOD || cell === STONE || cell === ICE)) {
        sim.markBreachSource(x, y, 0);
        if (cell === ICE) {
          sim.world.temp[y * sim.world.width + x] = 36;
          sim.dirty.paint(x, y);
          sim.changed = true;
        } else {
          sim.brush(x, y, 0, AIR);
          if (cell === WOOD) sim.recordMaterialAudio('woodBreak',x,y);
          if (stockDrill && ++cut >= 2) { this.contact(sim,s,x,y,lastX,lastY,t); return; }
        }
      } else if (cell !== AIR && phase[cell] !== GAS && cell !== SPARK && !(lens && cell === CRYSTAL)) {
        this.impact(sim, s, x, y, lastX, lastY, t);
        return;
      }
      this.trail(sim, s, x, y);
      lastX = x;
      lastY = y;
    }
    this.contact(sim, s, lastX, lastY, lastX, lastY, t);
    releaseInfusion(s.infusion, sim, lastX, lastY, s.vx, s.vy);
    if (s.m === 'TRIGGER_LIGHTNING') this.arc(sim, lastX, lastY, 125, t);
  }
  step(
    sim: SimulationEngine,
    x: number,
    y: number,
    aimX: number,
    aimY: number,
    fire: boolean,
    target?: Targets,
    heldChannel = false,
  ) {
    this.activeWorld = sim.world;
    this.roles.step(); this.emission = Math.max(0, this.emission - 1);
    this.fx.tick();
    recoverSlots(this.slots, sim.world, x, y, this.rigField, this.tuning.cooling, this);
    const w = this.slots[this.selected],
      v = spells[w.projectile], stats = w.rig && rigStats(w.rig),
      paired = isBolt(w.projectile) && this.ascensions.includes('double'),
      n = (w.modifier === 'TRIPLE_CAST' ? 3 : stats?.count ?? 1) * (paired ? 2 : 1) + +this.tuning.glass,
      cost = this.manaCost();
    if (stats && (!stats.ready || w.overheated || (w.rig?.CHASSIS === 'drill' && !heldChannel))) fire = false;
    const charge = w.rig ? rigCharge(w) : w.mana;
    if (fire && !w.cooldown && charge < cost) this.onNotice?.(w.rig ? '电容蓄能中' : 'NO MANA', x, y);
    const allowed=fire&&!w.cooldown&&charge>=cost&&Math.hypot(aimX-x,aimY-y)>.01;
    const accepted=allowed&&(!w.program||
      this.programs.launch(w.program,x,y,Math.atan2(aimY-y,aimX-x),w.affix,earnedProgram(w)));
    if(accepted){
      castCost(sim,w.amplifier,x,y,aimX-x,aimY-y,this.owner);
      if (w.rig) w.charge = charge - cost;
      else w.mana -= cost;
      this.casts++;
      this.emission=3;
      beginRecovery(w,this.carry,this.ascensions,this.tuning.overclock?1.2:1);
      if(w.program)this.shots++;
    }
    this.programs.step(sim,target);
    if(accepted&&!w.program){
      const infusion = reserveInfusion(w), role=this.roles.ticket(w.modifier);
      const {power,venting}=tunedDischarge(w,aimX-x,aimY-y,this.tuning,this.owner);
      if (w.overheated && this.tuning.siphon) this.owner?.hurt?.(8, '热能过载');
      const hammer = isBolt(w.projectile) && this.ascensions.includes('hammer');
      const speed = w.amplifier === 'HIGH_PRESSURE' || hammer ? 1.8 : 1;
      if (w.projectile === 'THERMITE_LANCE' && this.owner) {
        const d = Math.hypot(aimX - x, aimY - y);
        this.owner.vx -= 2.8 * (aimX - x) / d;
        this.owner.vy -= 2.8 * (aimY - y) / d;
      }
      const drops = w.projectile === 'CRYO_JET' ? 14 : w.projectile === 'TAR_WEB' ? 18 : 1;
      for (let i = 0; i < n; i++) {
        const sprayHits = drops > 1 ? this.shotPool.spraySet() : undefined;
        for (let j = 0; j < drops; j++) {
          const spreadUnit = drops > 1 ? 2 * j / (drops - 1) - 1 : 2 * this.random() - 1;
          const theta =
            Math.atan2(aimY - y, aimX - x) +
            ((spreadUnit * wandSpread(w) + volleyAngle(i, n, paired)) * Math.PI) / 180;
          const s = this.shotPool.take();
          if (!s) continue;
          s.x = x; s.y = y; s.dist = 0;
          const velocity = (stats?.speed ?? v[2]) * speed;
          s.vx = Math.cos(theta) * velocity; s.vy = Math.sin(theta) * velocity;
          s.rig = w.rig;
          if (s.rig) s.rigPower = power;
          loadRigPacket(s,w,!i,!!stats?.stock,venting);
          s.sprayHits = sprayHits; s.infusion = infusion; s.role = role;
          s.rangeScale = speed > 1 ? 1.4 : drops === 1 ? 1 : 0.66 + this.random() * 0.34;
          if (s.rig?.CHASSIS === 'pulse') s.rangeScale = 34 / v[4];
          s.amp = w.amplifier; s.p = w.projectile; s.m = w.modifier; s.affix = w.affix;
          this.shots++;
          if (s.p === 'PRISM_BEAM') {
            this.lastPrismRays = tracePrism(sim,x,y,theta,this.light.bind(this),
              (a,b) => targetAt(target,a,b),
              (z, p, a, b) => this.hit(z, 'PRISM_BEAM', s.m, '', p * (s.rigPower ?? 1), a, b, s.affix, s),
              (a,b) => {
                this.contact(sim, s, a, b, a, b, target);
                releaseInfusion(infusion,sim,a,b,s.vx,s.vy);
              },w.amplifier==='FOCUS');
          } else if (s.p === 'MINING_LASER' || s.p === 'CHAIN_LIGHTNING') this.ray(sim, s, target);
          else { this.moving.push(s); continue; }
          this.shotPool.release(s);
        }
      }
    }
    let live = 0;
    for (let i = 0; i < this.moving.length; i++) {
      const shot = this.moving[i];
      if (this.advanceShot(sim, shot, target)) this.moving[live++] = shot;
      else this.shotPool.release(shot);
    }
    this.moving.length = live;
  }
  private advanceShot(sim: SimulationEngine, s: Shot, target?: Targets) {
      if (this.rogue && sim.airflow.couplingEnabled) {
        s.vx += Math.max(-0.12, Math.min(0.12, sim.airflow.velocityX(s.x, s.y) * 0.055));
        s.vy += Math.max(-0.12, Math.min(0.12, sim.airflow.velocityY(s.x, s.y) * 0.055));
      }
      const piercing = this.tuning.penetrate || s.p === 'SPARK_BOLT' && this.ascensions.includes('pierce');
      const v = spells[s.p],
        dx = s.vx,
        dy = s.vy,
        length = Math.hypot(dx, dy),
        steps = Math.ceil(length * 2);
      if (s.p === 'FIREBALL' && sim.airflow.couplingEnabled) sim.airflow.wake(s.x, s.y, dx * 0.28, dy * 0.28);
      let px = Math.floor(s.x),
        py = Math.floor(s.y);
      for (let i = 1; i <= steps; i++) {
        const a = Math.floor(s.x + (dx * i) / steps),
          b = Math.floor(s.y + (dy * i) / steps);
        if (!valid(sim, a, b)) {
          this.contact(sim, s, px, py, px, py, target);
          releaseInfusion(s.infusion, sim, px, py, dx, dy);
          return false;
        }
        const cell = sim.world.mat[b * sim.world.width + a];
        if (a !== px || b !== py) s.dist += smokeLoss(cell, s.amp);
        const hit = targetAt(target, a, b);
        const blocked = cell !== AIR && phase[cell] !== GAS && cell !== SPARK;
        const pass = s.amp === 'FOCUS' || (piercing && !blocked && hit?.combatant && !!hit.stains);
        if (hit && pass) {
          if (!s.pierced.has(hit) && !s.sprayHits?.has(hit)) {
            boltContact(this.ascensions, sim, s, a, b, hit);
            if (s.rig) hit.onRigImpact?.(s.rig);
            this.hit(hit, s.p, s.m, '', v[1] * (s.rigPower ?? 1), a, b, undefined, s);
            s.sprayHits?.add(hit);
          }
          s.pierced.add(hit);
        }
        if ((hit && !pass) || blocked) {
          this.impact(sim, s, a, b, px, py, target);
          return false;
        }
        if (a !== px || b !== py) this.trail(sim, s, px, py);
        px = a;
        py = b;
      }
      s.x += dx;
      s.y += dy;
      s.vy += s.rig?.CHASSIS === 'mortar' ? .093 : v[3];
      s.dist += length;
      if (s.dist >= v[4] * (s.rangeScale ?? 1) * (s.amp === 'FOCUS' ? 1.8 : 1)) {
        this.impact(sim, s, px, py, px, py, target);
        return false;
      }
      return true;
  }
}
