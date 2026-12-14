import { absorbDamage, acquireShell, addWound, consumeWound, livingResources, PRESSURE_CAPACITY,
  sampleLivingResources } from './LivingResources';
import { groundImpact, sweepKick, type CombatTarget, type CombatHit } from './CombatVerbs';
import type { SimulationEngine } from '../core/SimulationEngine';
import { FOUNDATION } from '../core/TerrainHardness';
import { AIR, ICE, SAND, LIQUID, phase, WATER, ignition } from '../core/materials';
import type { LightField } from '../render/LightField';
import { IncidentTrail, loadedFailingGate, nearbyIgnition, type DangerCue, type FloodGate } from './IncidentTrail';
import { StainComponent } from './Stains';
import { lastTouchedPixel, pixelAABBBlocked, recoverPlayerPose, stepUpHeight } from './PlayerCollision';
import { scatterFooting } from './PlayerFooting';
export { pixelAABBBlocked, registerOneWayPlatforms } from './PlayerCollision';

export interface PlayerInput {
  left: boolean;
  right: boolean;
  thrust: boolean;
  thrustTap?: boolean;
  touchAxis?: number;
  dive?: boolean;
}
const THRUST_HOLD_TICKS = 4;
const JUMP_VELOCITY = -1.45;
export class Player {
  bloodPact = false;
  readonly width = 6;
  readonly height = 12;
  readonly stains = new StainComponent();
  x = 0;
  y = 0;
  vx = 0;
  vy = 0;
  hp = 100;
  stamina = 100;
  resources = livingResources();
  get maxHp() { return this.resources.maxHealth; }
  growHealth(amount: number) {
    if (!Number.isSafeInteger(amount) || amount <= 0 || this.dead ||
        !Number.isSafeInteger(this.maxHp + amount)) return false;
    this.resources.maxHealth += amount;
    this.hp += amount;
    return true;
  }
  reinforceShell() { if (!this.dead) acquireShell(this.resources); }
  heal(amount: number) {
    if (this.dead || !Number.isFinite(amount) || amount <= 0) return 0;
    const before = this.hp;
    this.hp = Math.min(this.maxHp, this.hp + amount);
    const r = this.resources;
    if (r.wound > this.maxHp - this.hp) consumeWound(r, r.wound - (this.maxHp - this.hp));
    return this.hp - before;
  }
  salvageWound(fraction: number) {
    const r = this.resources;
    if (this.dead || !r.woundTicks || !r.wound) return 0;
    const returned = Math.min(this.maxHp - this.hp, r.wound * fraction);
    consumeWound(r, returned);
    return this.heal(returned);
  }
  recoverMomentum(amount: number) {
    if (this.dead) return;
    const r = this.resources;
    r.pressure = Math.min(PRESSURE_CAPACITY, r.pressure + amount);
    this.stamina = Math.min(this.staminaMax, this.stamina + amount * .65);
  }
  facing = 1;
  stunTicks = 0;
  grounded = false;
  jetting = false;
  hotJet = false;
  private thrustHeld = 0;
  private fireOverloadTicks = 0;
  activateThrustOverheat() { this.fireOverloadTicks = 24; }
  releaseThrust() {
    this.thrustHeld = 0;
    this.jetting = this.hotJet = false;
  }
  private dropping = false;
  private safeX = 0;
  private safeY = 0;
  private dashTicks = 0;
  private dashCooldown = 0;
  private dashDirection = 1;
  private kickCooldown = 0;
  private plunge = false;
  onSlam?: (x: number, y: number, radius: number) => void;
  get rolling() { return this.dashTicks > 0; }
  get diving() { return this.plunge; }
  get rollRecovery() { return this.dashCooldown; }
  get kicking() { return this.kickCooldown > 12; }
  triggerDash() { return this.triggerRoll(); }
  triggerRoll() {
    if (this.dead || this.stunTicks || this.plunge || this.dashCooldown || this.stamina < 16) return false;
    this.dashDirection = this.facing;
    this.dashTicks = 6;
    this.dashCooldown = 34;
    this.stamina -= 16;
    return true;
  }
  triggerDive(sim: SimulationEngine) {
    if (this.dead || this.stunTicks || this.rolling || this.plunge || this.stamina < 8) return false;
    if (pixelAABBBlocked(sim, this.x, this.y + .16, this.width, this.height, this.y + this.height)) return false;
    this.plunge = true;
    this.stamina -= 8;
    this.jetting = this.hotJet = false;
    return true;
  }
  triggerKick<T extends CombatTarget>(sim: SimulationEngine, targets: readonly T[] = [], hit?: CombatHit<T>) {
    if (this.dead || this.stunTicks || this.rolling || this.plunge || this.kickCooldown) return false;
    this.kickCooldown = 18;
    const dir = this.facing < 0 ? -1 : 1;
    sweepKick(sim, this.x + (dir > 0 ? this.width : 0), this.y + 9, dir, targets, hit);
    return true;
  }
  staminaMax = 100;
  fireWard = false;
  insulated = false;
  rogueFairness = false;
  onDangerCue?: (cue: DangerCue) => void;
  floodGates: readonly FloodGate[] = [];
  readonly trail = new IncidentTrail();
  private lastWarning = { oil: -180, flood: -180 };
  private protectionTicks = 0;
  private voluntaryDescent = 0;
  get heartbeat() {
    return this.protectionTicks / 36;
  }
  get causalChain() {
    return this.trail.recent(this.ticks);
  }
  cursedVulnerable = 0; // CURSED_VULNERABLE, in active simulation ticks
  lastDamageSource = '';
  private immunity = 0;
  private impulseTicks = 0;
  private fallDistance = 0;
  shove(vx:number,vy:number) {
    this.vx+=vx; this.vy=Math.min(this.vy,vy);
    this.impulseTicks=12; this.stunTicks=Math.max(this.stunTicks,10);
  }
  private ticks = 0;
  get dead() {
    return this.hp <= 0;
  }
  lantern(field: LightField) {
    if (!this.dead) field.point(this.x + 3, this.y + 6, 255, 165, 65, 91);
  }
  get invulnerable() {
    return this.immunity > 0 || this.rolling;
  }
  get flashing() {
    return this.invulnerable && this.immunity % 6 < 3;
  }
  reset(x: number, y: number) {
    this.x = this.safeX = x;
    this.y = this.safeY = y;
    this.vx = this.vy = this.stunTicks = this.immunity = this.ticks = 0;
    this.dashTicks = this.dashCooldown = this.kickCooldown = 0;
    this.plunge = this.dropping = false;
    this.fallDistance=this.impulseTicks=0;
    this.resources = livingResources();
    this.hp = this.maxHp;
    this.stamina = this.staminaMax;
    this.facing = 1;
    this.grounded = this.jetting = this.hotJet = false;
    this.thrustHeld = this.fireOverloadTicks = 0;
    this.cursedVulnerable = 0;
    this.lastDamageSource = '';
    this.stains.reset();
    this.trail.reset();
    this.lastWarning = { oil: -180, flood: -180 };
    this.protectionTicks = this.voluntaryDescent = 0;
  }
  hurt(amount: number, source: string, voluntaryLava = false) {
    if (this.dead || !(amount > 0) || !Number.isFinite(amount)) return false;
    if (this.rolling) {
      if (this.dashTicks >= 3 && this.rogueFairness && amount >= 6 &&
          !/窒息|缺氧|溺水|高压|熔岩|腐蚀/.test(source)) {
        this.recoverMomentum(16);
        this.dashCooldown = Math.min(this.dashCooldown, 27);
        this.dashTicks = Math.min(this.dashTicks, 2);
      }
      return false;
    }
    if (this.immunity) return false;
    if (this.cursedVulnerable && ['游火灵', '石炮塔', '油泥怪', '火药甲虫'].includes(source)) amount *= 2;
    amount *= this.stains.physicalScale(source);
    const r = this.resources, previous = this.hp;
    if (this.rogueFairness) amount = absorbDamage(r, amount, source);
    const saved = this.rogueFairness && this.hp > this.maxHp * .4 && amount >= this.hp &&
      !(voluntaryLava && source === '熔岩');
    this.hp = saved ? 1 : Math.max(0, this.hp - amount);
    if (this.rogueFairness && !this.dead && !saved) {
      addWound(r, (previous - this.hp) * .45);
    }
    if (saved) this.protectionTicks = 36;
    if (this.rogueFairness) this.trail.record(this.ticks, source, saved ? source + '（一血保护）' : source);
    this.lastDamageSource = source;
    this.immunity = saved ? 36 : 18;
    return true;
  }
  recordNearbyBlast(x: number, y: number, strength: number) {
    const distance = Math.hypot(x - this.x - this.width / 2, y - this.y - this.height / 2);
    if (this.rogueFairness && !this.dead && distance <= Math.min(28, strength))
      this.trail.record(this.ticks, 'blast', '身旁发生爆燃');
  }
  private sampleDanger(sim: SimulationEngine) {
    const s = this.stains;
    if (!s.burning && s.oiled >= 1 && this.ticks % 12 === 0)
      this.trail.record(this.ticks, 'oil', '沾油 ' + Math.round(s.oiled) + '%');
    if (s.jetOilFire && s.burning && this.jetting)
      this.trail.record(this.ticks, 'jet', '喷气火星点燃油污');
    if (this.ticks % 8 !== 0) return;
    const x = Math.floor(this.x + 3), y = Math.floor(this.y + 6);
    if (s.oiled > 10 && this.ticks - this.lastWarning.oil > 150 && nearbyIgnition(sim.world, x, y)) {
      this.lastWarning.oil = this.ticks;
      this.onDangerCue?.('oil');
    }
    if (this.ticks - this.lastWarning.flood > 150 && loadedFailingGate(sim.world, this.floodGates, x, y)) {
      this.lastWarning.flood = this.ticks;
      this.onDangerCue?.('flood');
      this.trail.record(this.ticks, 'flood', '头顶储液闸破损');
    }
  }
  private blocked(s: SimulationEngine, x: number, y: number) {
    return pixelAABBBlocked(s, x, y, this.width, this.height, this.dropping ? Infinity : this.y + this.height);
  }
  /** Called before movement and after late terrain commits. Normal ticks do not run a search. */
  recoverFromTerrain(s: SimulationEngine) {
    if (this.dead) return false;
    if (!this.blocked(s, this.x, this.y)) {
      // Keep a recent standable anchor outside the few cells that can change in a single tick.
      if (!Number.isFinite(this.safeX + this.safeY) ||
          this.grounded && Math.abs(this.x - this.safeX) + Math.abs(this.y - this.safeY) >= 12) {
        this.safeX = this.x; this.safeY = this.y;
      }
      return false;
    }
    const pose = recoverPlayerPose(s, this, this.safeX, this.safeY);
    if ((pose.x - this.x) * this.vx < 0) this.vx = 0;
    if ((pose.y - this.y) * this.vy < 0) this.vy = 0;
    if (pose.y < this.y) this.fallDistance = 0;
    this.x = pose.x; this.y = pose.y;
    this.grounded = this.blocked(s, this.x, this.y + 0.16);
    return true;
  }
  // Move only loose sand in contact with the body, preserving every grain and its cell state.
  private clearSand(s: SimulationEngine, x: number, y: number, dir: number) {
    const l = Math.floor(x), r = lastTouchedPixel(x, this.width) + 1;
    const t = Math.max(0, Math.floor(y)), b = Math.min(s.world.height, lastTouchedPixel(y, this.height) + 1);
    for (let j = t; j < b; j++)
      for (let i = Math.max(0, l); i < Math.min(s.world.width, r); i++) {
        const k = j * s.world.width + i;
        if (s.world.mat[k] !== SAND || (s.world.flags[k] & FOUNDATION) || s.world.isBedrock(i, j)) continue;
        for (let attempt = 0; attempt < 2; attempt++) {
          const d = attempt ? -dir : dir;
          let dst = d > 0 ? r : l - 1;
          while (
            dst >= 0 &&
            dst < s.world.width &&
            Math.abs(dst - i) <= 12 &&
            s.world.mat[j * s.world.width + dst] === SAND
          )
            dst += d;
          if (
            dst < 0 ||
            dst >= s.world.width ||
            Math.abs(dst - i) > 12 ||
            s.world.isBedrock(dst, j) ||
            s.world.mat[j * s.world.width + dst] !== AIR
          )
            continue;
          s.world.swap(k, j * s.world.width + dst);
          s.dirty.paint(i, j);
          s.dirty.paint(dst, j);
          s.changed = true;
          break;
        }
      }
  }
  step(s: SimulationEngine, input: PlayerInput) {
    if (this.dead) {
      this.jetting = this.hotJet = this.plunge = false;
      this.dashTicks = 0;
      return;
    }
    this.ticks++;
    if (this.cursedVulnerable) this.cursedVulnerable--;
    if (this.protectionTicks) this.protectionTicks--;
    if (this.dashCooldown) this.dashCooldown--;
    if (this.kickCooldown) this.kickCooldown--;
    if (this.stunTicks) { this.dashTicks = 0; this.plunge = false; }
    if (this.immunity) this.immunity--;
    this.dropping = !this.plunge && Boolean(input.dive);
    const dir = this.stunTicks ? 0 : (Number(input.right) - Number(input.left)) || input.touchAxis || 0;
    if (dir) this.facing = Math.sign(dir);
    this.clearSand(s, this.x, this.y, this.facing);
    this.recoverFromTerrain(s);
    this.grounded = this.blocked(s, this.x, this.y + 0.16);
    const launchedFromSupport = this.grounded;
    const r = this.resources;
    if (this.rogueFairness && sampleLivingResources(r, s, this.x + 3, this.y + 2)) this.salvageWound(.65);
    let water = 0, liquid = 0;
    for (let j = 0; j < this.height; j++)
      for (let i = 0; i < this.width; i++) {
        const m = s.world.mat[(Math.floor(this.y) + j) * s.world.width + Math.floor(this.x) + i];
        if (m === WATER) water++;
        if (phase[m] === LIQUID) liquid++;
      }
    liquid /= this.width * this.height;
    water /= this.width * this.height;
    // A new press on a support launches ballistically. Held input may engage the
    // arcane motor only while airborne; holding through a landing cannot auto-jump.
    const held = input.thrustTap ? 0 : this.thrustHeld || 0;
    this.thrustHeld = input.thrust ? Math.min(THRUST_HOLD_TICKS, held + 1) : 0;
    const canLift = !this.dropping && !this.plunge && !this.rolling && !this.stunTicks;
    const jumping = this.grounded && canLift && (input.thrustTap || this.thrustHeld === 1);
    if (jumping) this.vy = Math.min(this.vy, JUMP_VELOCITY);
    const canPressurize = !this.rogueFairness || r.pressure >= 1;
    this.jetting = !this.grounded && canLift && canPressurize && this.stamina >= 1 &&
      this.thrustHeld >= THRUST_HOLD_TICKS;
    const oily = this.stains.oiled > 0 && this.stains.wet <= 20;
    this.hotJet = this.jetting && (oily || this.fireOverloadTicks > 0);
    if (this.fireOverloadTicks > 0) this.fireOverloadTicks--;
    if (this.jetting) {
      this.stamina -= 1;
      if (this.rogueFairness) r.pressure = Math.max(0, r.pressure - 1);
      const px = Math.floor(this.x + this.width / 2),
        py = lastTouchedPixel(this.y, this.height) + 1;
      if (py < s.world.height && px >= 0 && px < s.world.width) {
        s.airflow.wake(px, py, -this.vx * 0.22, 1.2);
        if (this.hotJet) {
          if (this.ticks % 2 === 1)
            s.particles.spark(px + 0.5, py - 0.4, ((this.ticks % 7) - 3) * 0.1, 1.45, 12);
          const k = py * s.world.width + px;
          if (ignition[s.world.mat[k]]) {
            s.chemistry.ignite(k);
            s.dirty.paint(px, py);
            s.changed = true;
          }
        }
      }
    } else if (!input.thrust && !jumping)
      this.stamina = Math.min(this.staminaMax, this.stamina +
        (this.grounded ? 1.5 : .45) * (this.rogueFairness ? r.breath : 1));
    const foot=Math.floor(this.y+this.height+0.16)*s.world.width+Math.floor(this.x+this.width/2);
    const icy=this.grounded && s.world.mat[foot]===ICE;
    const cap=this.impulseTicks?6:1.65, friction=icy?0.987:this.stains.oiled>0?0.97:0.66;
    if(this.impulseTicks) this.impulseTicks--;
    const priorY=this.y;
    this.vx =
      Math.max(
        -cap,
        Math.min(cap, this.vx * (this.impulseTicks?0.95:dir?0.86:friction) + 0.34 * dir),
      ) *
      (1 - 0.18 * water);
    if (this.dashTicks) {
      this.vx = this.dashDirection * (3.1 + this.dashTicks * 0.25) * (1 - 0.48 * liquid);
      this.dashTicks--;
    }
    const buoyancy = (this.dropping ? 0.4 : -0.23) * water;
    this.vy = Math.max(
      -2.5,
      Math.min(3, (this.vy + 0.16 + buoyancy - (this.jetting ? 0.4 : 0)) * (1 - 0.22 * water)),
    );
    if (this.plunge) this.vy = 6.6 * (1 - .65 * liquid);
    const stride = this.stains.movementScale;
    const dx = this.vx * stride, dy = this.vy * (this.jetting || this.vy < 0 ? stride : 1);
    const n = Math.ceil(Math.max(1, Math.abs(dx) * 2, Math.abs(dy) * 2));
    for (let k = 0; k < n; k++) {
      const nx = this.x + (this.vx ? dx / n : 0);
      if (this.vx) {
        const footing = !jumping && !this.jetting && !this.plunge && !this.dropping && !this.stunTicks && this.vy >= 0;
        if (footing && dir) scatterFooting(s, this.x, this.y, nx, this.width, this.height, this.vx);
        if (!this.blocked(s, nx, this.y)) this.x = nx;
        else {
          const rise = footing ? stepUpHeight(s, this.x, this.y, nx, this.width, this.height) : 0;
          if (rise) { this.x = nx; this.y -= rise; }
          else this.vx = 0;
        }
      }
      const ny = this.y + (this.vy ? dy / n : 0);
      if (!this.blocked(s, this.x, ny)) this.y = ny;
      else if (this.vy) {
        const snapped = this.vy > 0
          ? lastTouchedPixel(ny, this.height) - this.height
          : Math.floor(ny) + 1;
        if (!this.blocked(s, this.x, snapped)) this.y = snapped;
        if (this.plunge && this.vy > 0) {
          this.plunge = false;
          const footX = Math.floor(this.x + this.width / 2), footY = Math.round(this.y + this.height) - 1;
          if (footY + 1 < s.world.height) {
            const radius = Math.round(14 + this.vy * 1.5);
            groundImpact(s, footX, footY, radius);
            this.onSlam?.(footX, footY, radius);
          }
        }
        this.vy = 0;
      }
    }
    this.grounded = this.blocked(s, this.x, this.y + 0.16);
    if(this.jetting || water>0.22 || this.vy<0)this.fallDistance=0;
    else this.fallDistance+=Math.max(0,this.y-priorY);
    if(this.grounded) {
      if(this.fallDistance>=58 && this.stains.brittleTicks>0)
        this.hurt(Math.min(36,Math.round(this.fallDistance/5)),'脆化坠落');
      this.fallDistance=0;
    }
    if (this.stunTicks) this.stunTicks--;
    const priorOil = this.stains.oiled, priorBurn = this.stains.burning, priorAcid = this.stains.corroded;
    this.stains.step(s, this.x, this.y, this.width, this.height, Math.abs(this.vx) > 0.1, this.hotJet);
    if (this.rogueFairness) {
      if (priorBurn <= 0 && this.stains.burning > 0 && priorOil > 0)
        this.trail.record(this.ticks, 'oil', '沾油 ' + Math.round(priorOil) + '%');
      // Only a controlled departure from a ledge counts. Steering mid-fall after a breach is not consent.
      if (launchedFromSupport && !this.grounded && dir && !this.jetting && !this.stunTicks)
        this.voluntaryDescent = 120;
      else if (this.grounded || this.stunTicks || this.jetting) this.voluntaryDescent = 0;
      else if (this.voluntaryDescent) this.voluntaryDescent--;
      this.sampleDanger(s);
      if (priorAcid >= 16 && this.stains.corroded <= priorAcid - 3) this.salvageWound(.28);
    }
    if (this.insulated && this.stains.damageSource === '电击') this.stains.stunTicks = 0;
    if (this.stains.damage) {
      const source = this.stains.damageSource;
      const q =
        this.fireWard && (source === '火焰' || source === '熔岩')
          ? 0.35
          : this.insulated && source === '电击'
            ? 0.45
            : 1;
      const flame = source === '火焰';
      const fireCause = flame && s.atmosphere.inFlash(this.x,this.y,this.width,this.height)
        ? '消防回燃' : flame && this.stains.jetOilFire ? '喷气火星引燃了身上的原油' : source;
      this.hurt(
        this.stains.damage * q * (this.bloodPact && (source === '腐蚀' || this.stains.wet > 0) ? 2 : 1),
        fireCause,
        source === '熔岩' && this.voluntaryDescent > 0,
      );
    }
    this.stunTicks = Math.max(this.stunTicks, this.stains.stunTicks);
  }
}
