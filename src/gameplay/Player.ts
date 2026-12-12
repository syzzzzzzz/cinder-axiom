import { groundImpact, sweepKick, type CombatTarget, type CombatHit } from './CombatVerbs';
import type { SimulationEngine } from '../core/SimulationEngine';
import { AIR, ICE, SAND, SPARK, SOLID, POWDER, LIQUID, phase, WATER, WOOD, ignition } from '../core/materials';
import type { LightField } from '../render/LightField';
import { IncidentTrail, loadedFailingGate, nearbyIgnition, type DangerCue, type FloodGate } from './IncidentTrail';
import { StainComponent } from './Stains';

export interface PlayerInput {
  left: boolean;
  right: boolean;
  thrust: boolean;
  touchAxis?: number;
  dive?: boolean;
}
const eps = 1e-6;
type Platform = { x: number; y: number; width: number; height: number };
// Sparse wood-only index; destroying a board immediately invalidates its collision.
const platforms = new WeakMap<SimulationEngine['world'], Map<number, number>>();
export function registerOneWayPlatforms(world: SimulationEngine['world'], rects: readonly Platform[]) {
  const cells = new Map<number, number>();
  for (const r of rects)
    for (let y = r.y; y < r.y + r.height; y++)
      for (let x = r.x; x < r.x + r.width; x++) cells.set(y * world.width + x, r.y);
  platforms.set(world, cells);
}
export function pixelAABBBlocked(
  s: SimulationEngine,
  x: number,
  y: number,
  width: number,
  height: number,
  previousBottom?: number,
) {
  const oneWay = platforms.get(s.world);
  const r = Math.ceil(x + width - eps),
    b = Math.ceil(y + height - eps);
  if (x < -eps || y < -eps || r > s.world.width || b > s.world.height) return true;
  for (let j = Math.floor(y + eps); j < b; j++)
    for (let i = Math.floor(x + eps); i < r; i++) {
      const idx = j * s.world.width + i,
        m = s.world.mat[idx];
      if (m === WOOD && previousBottom !== undefined && oneWay) {
        const surface = oneWay.get(idx);
        if (surface !== undefined && previousBottom > surface + eps) continue;
      }
      if (m !== AIR && m !== SPARK && (phase[m] === SOLID || phase[m] === POWDER)) return true;
    }
  return false;
}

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
  facing = 1;
  stunTicks = 0;
  grounded = false;
  jetting = false;
  private dropping = false;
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
    this.jetting = false;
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
    this.x = x;
    this.y = y;
    this.vx = this.vy = this.stunTicks = this.immunity = this.ticks = 0;
    this.dashTicks = this.dashCooldown = this.kickCooldown = 0;
    this.plunge = this.dropping = false;
    this.fallDistance=this.impulseTicks=0;
    this.hp = 100;
    this.stamina = this.staminaMax;
    this.facing = 1;
    this.grounded = this.jetting = false;
    this.cursedVulnerable = 0;
    this.lastDamageSource = '';
    this.stains.reset();
    this.trail.reset();
    this.lastWarning = { oil: -180, flood: -180 };
    this.protectionTicks = this.voluntaryDescent = 0;
  }
  hurt(amount: number, source: string, voluntaryLava = false) {
    if (this.dead || this.invulnerable || !(amount > 0)) return false;
    if (this.cursedVulnerable && ['游火灵', '石炮塔', '油泥怪', '火药甲虫'].includes(source)) amount *= 2;
    amount *= this.stains.physicalScale(source);
    const saved = this.rogueFairness && this.hp > 40 && amount >= this.hp && !(voluntaryLava && source === '熔岩');
    this.hp = saved ? 1 : Math.max(0, this.hp - amount);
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
  // Move only loose sand in contact with the body, preserving every grain and its cell state.
  private clearSand(s: SimulationEngine, x: number, y: number, dir: number) {
    const l = Math.floor(x + eps),
      r = Math.ceil(x + this.width - eps),
      t = Math.max(0, Math.floor(y + eps)),
      b = Math.min(s.world.height, Math.ceil(y + this.height - eps));
    for (let j = t; j < b; j++)
      for (let i = Math.max(0, l); i < Math.min(s.world.width, r); i++) {
        const k = j * s.world.width + i;
        if (s.world.mat[k] !== SAND) continue;
        for (const d of [dir, -dir]) {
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
      this.jetting = this.plunge = false;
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
    this.grounded = this.blocked(s, this.x, this.y + 0.16);
    const launchedFromSupport = this.grounded;
    let water = 0, liquid = 0;
    for (let j = 0; j < this.height; j++)
      for (let i = 0; i < this.width; i++) {
        const m = s.world.mat[(Math.floor(this.y) + j) * s.world.width + Math.floor(this.x) + i];
        if (m === WATER) water++;
        if (phase[m] === LIQUID) liquid++;
      }
    liquid /= this.width * this.height;
    water /= this.width * this.height;
    this.jetting = input.thrust && !this.plunge && !this.rolling && !this.stunTicks && this.stamina >= 1;
    if (this.jetting) {
      this.stamina -= 1;
      const px = Math.floor(this.x + this.width / 2),
        py = Math.ceil(this.y + this.height - eps);
      if (py < s.world.height && px >= 0 && px < s.world.width) {
        s.airflow.wake(px, py, -this.vx * 0.22, 1.2);
        if (this.ticks % 2 === 1)
          s.particles.spark(px + 0.5, py - 0.4, ((this.ticks % 7) - 3) * 0.1, 1.45, 12);
        const k = py * s.world.width + px;
        if (ignition[s.world.mat[k]]) {
          s.chemistry.ignite(k);
          s.dirty.paint(px, py);
          s.changed = true;
        }
      }
    } else if (!input.thrust)
      this.stamina = Math.min(this.staminaMax, this.stamina + (this.grounded ? 1.5 : 0.45));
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
        this.clearSand(s, nx, this.y, this.facing);
        if (!this.blocked(s, nx, this.y)) this.x = nx;
        else {
          let climbed = false;
          if (!this.jetting && this.grounded)
            for (let h = 1; h <= 3; h++) {
              if (this.blocked(s, this.x, this.y - h)) break;
              if (!this.blocked(s, nx, this.y - h)) {
                this.x = nx;
                this.y -= h;
                climbed = true;
                break;
              }
            }
          if (!climbed) this.vx = 0;
        }
      }
      const ny = this.y + (this.vy ? dy / n : 0);
      if (!this.blocked(s, this.x, ny)) this.y = ny;
      else if (this.vy) {
        const snapped = this.vy > 0 ? Math.floor(ny + this.height) - this.height : Math.ceil(ny);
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
    const priorOil = this.stains.oiled, priorBurn = this.stains.burning;
    this.stains.step(s, this.x, this.y, this.width, this.height, Math.abs(this.vx) > 0.1, this.jetting);
    if (this.rogueFairness) {
      if (priorBurn <= 0 && this.stains.burning > 0 && priorOil > 0)
        this.trail.record(this.ticks, 'oil', '沾油 ' + Math.round(priorOil) + '%');
      // Only a controlled departure from a ledge counts. Steering mid-fall after a breach is not consent.
      if (launchedFromSupport && !this.grounded && dir && !this.jetting && !this.stunTicks)
        this.voluntaryDescent = 120;
      else if (this.grounded || this.stunTicks || this.jetting) this.voluntaryDescent = 0;
      else if (this.voluntaryDescent) this.voluntaryDescent--;
      this.sampleDanger(s);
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
