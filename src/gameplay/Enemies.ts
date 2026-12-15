import { nativeKind, nativeThink, type NativeKind } from './enemies/AbyssNativeEnemies';
import { isInteractive, type InteractiveEnemyKind } from './enemies/BiomeInteractiveEnemies';
import { stepInteractive, releaseReaction } from './enemies/InteractiveEnemyBehaviors';
import { countDeath } from './meta/CombatWitness';
import { signal } from './meta/Campaign';
import { enemyKillKind } from './EnemyKillAttribution';
import { admitBoss, admitEnemy, advanceDeaths, deathCauseOf, deathJournal, type DeathCause,
  drawDeaths, DEATH_LIMIT } from './EnemyDeaths';
import { preparePhysicalContact } from './EnemyPhysicalContact';
import { pushActor } from './WaveImpulse';
import { emitDiscovery } from '../progression/DiscoverySignals';
import type { SimulationEngine } from '../core/SimulationEngine';
import {
  ICE, CRYSTAL, AIR, WATER, OIL, FIRE, STEAM, SPARK, ROCK, STONE, WOOD, LIQUID, phase,
} from '../core/materials';
import { Player, pixelAABBBlocked as blocked } from './Player';
import { Pickups } from './Pickups';
import type { EnemyKind as Kind, EnemySpawn as Spawn } from './WorldGen';
import { Enemy, enemyStats } from './EnemyBody';
import { hard, put, enemyLineOfSight, moveEnemy } from './EnemyTerrain';
import { drawEnemyNotices, drawEnemySprites } from './EnemySprites';
import { TacticalEnemies, isTactical, type TacticalCue } from './TacticalEnemies';
import { ecology, oilScatter, visible, mistPulse, slimeHearth, type CombatView } from './EnemyEcology';
import type { BiomeId } from './Biomes';
import { advanceBolts, BoltPool } from './EnemyBolts';
import { BiomePredators, predator, airborne } from './BiomePredators';
export { Enemy, enemyLineOfSight };
export class Enemies {
  deaths = deathJournal();
  private specialists=new BiomePredators();
  private tactical = new TacticalEnemies();
  dropBossGold(x: number, y: number) {
    if (!admitBoss(this.deaths, x, y)) return;
    for (let n = 0; n < 4; n++) this.pickups.drop(x, y, 6, 2, 2);
  }
  private worldWidth = 0;
  private depth = 1;
  private view?: CombatView;
  private biome: BiomeId = 'MINES';
  onWarning?: (kind: 'fuse' | 'aim' | 'mist' | TacticalCue, x: number, y: number) => void;
  breachKills = 0;
  backdraftKills = 0;
  physicalChainKills = 0;
  private mobs: Enemy[] = [];
  private readonly boltPool = new BoltPool();
  private readonly bolts = this.boltPool.active;
  private pickups = new Pickups();
  onDropGear?: (x: number, y: number, elite: boolean, enemy: Enemy) => void;
  onNotice?: (text: import('../ui/JuiceEffects').Notice, x: number, y: number) => void;
  onEnvironmentReward?: (x: number, y: number, multiplier?: 2 | 3) => void;
  onKill?: (kind: 'kill' | 'breach' | 'backdraft' | 'brittle' | 'chain', x: number, y: number,
    cause?: DeathCause) => void;
  private notices: { x: number; y: number; ttl: number; text: string }[] = [];
  onPhysicalDeath?: (kind: InteractiveEnemyKind | NativeKind, origin: ReturnType<typeof enemyKillKind>,
    source: string) => void;
  set clueMultiplier(fn: ((source: string) => number) | undefined) {
    for (const e of this.mobs) e.clueMultiplier = fn;
    this.activeClue = fn;
  }
  get clueMultiplier() { return this.activeClue; }
  declare private activeClue?: (source: string) => number;
  private rng = 1;
  declare private traitSeed?: number;
  private tick = 0;
  private blastTick = -1;
  private nk = 0;
  private ne = 0;
  get kills() { return this.nk; }
  get envKills() { return this.ne; }
  get gold() { return this.pickups.gold; }
  get coinCount() { return this.pickups.count; }
  get targets() { return this.mobs.filter((e) => !e.dead); }
  get audioTargets(): readonly Enemy[] { return this.mobs; }
  spawnOne(s: SimulationEngine, kind: string, x: number, y: number, elite = false) {
    if (
      !Object.prototype.hasOwnProperty.call(enemyStats, kind) ||
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      this.mobs.length + this.deaths.active.length >= DEATH_LIMIT
    )
      return false;
    const e = new Enemy(kind as Kind, Math.floor(x), Math.floor(y), elite, this.depth, this.traitSeed);
    if (
      e.x < 0 ||
      e.y < 0 ||
      e.x + e.width > s.world.width ||
      e.y + e.height > s.world.height ||
      blocked(s, e.x, e.y, e.width, e.height)
    )
      return false;
    e.timer = Math.floor(this.rand() * 25);
    e.clueMultiplier = this.activeClue;
    this.mobs.push(e);
    return true;
  }
  reset(spawns: readonly (Spawn & { elite?: boolean })[], seed = '5B', depth = 1) {
    if (spawns.length > DEATH_LIMIT) throw new RangeError('enemy admission capacity');
    this.deaths = deathJournal();
    this.depth = Math.max(1, Math.floor(depth));
    this.pickups.reset(seed);
    this.boltPool.clear(); this.tactical.reset(); this.specialists.reset();
    this.notices = [];
    this.nk = this.ne = this.tick = 0;
    this.breachKills = this.backdraftKills = this.physicalChainKills = 0;
    this.waveTick=this.blastTick=-1;
    this.rng = 2166136261;
    for (const c of seed) this.rng = Math.imul(this.rng ^ c.charCodeAt(0), 16777619);
    this.traitSeed = this.rng;
    this.mobs = spawns.map(v => Enemy.atSpawn(v, this.depth, this.traitSeed));
    for (const e of this.mobs) {
      e.timer = Math.floor(this.rand() * 25);
      e.clueMultiplier = this.activeClue;
    }
  }
  private rand() {
    this.rng = (Math.imul(this.rng, 1664525) + 1013904223) >>> 0;
    return this.rng / 4294967296;
  }
  private fire(e: Enemy, dx: number, dy: number, flame: boolean) {
    const l = Math.hypot(dx, dy) || 1,
      v = flame ? 1.25 : 4.6;
    this.boltPool.fire(e.x + e.width / 2, e.y + e.height / 2, v * dx / l, v * dy / l - (flame ? 0 : 0.15), flame);
  }
  private think(s: SimulationEngine, p: Player, e: Enemy) {
    const x = e.x + e.width / 2,
      y = e.y + e.height / 2,
      dx = p.x + p.width / 2 - x,
      dy = p.y + p.height / 2 - y,
      d = Math.hypot(dx, dy),
      side = Math.sign(dx) || 1;
    const ground = blocked(s, e.x, e.y + 0.6, e.width, e.height);
    e.tick++;
    e.timer--;
    e.turn = Math.max(0, e.turn - 1);
    e.flash = Math.max(0, e.flash - 1);
    if (e.kind === 'FIRE_WISP') e.stains.burning = 0;
    const burning = e.stains.burning > 0,
      corroded = e.stains.corroded > 0;
    e.stains.step(s, e.x, e.y, e.width, e.height, Math.abs(e.vx) > 0.1, false);
    const st = e.stains;
    if (this.biome === 'FLOODED') {
      st.wet = Math.min(100, st.wet + 0.13);
      st.burning = Math.max(0, st.burning - 0.3);
    }
    if (e.kind === 'FIRE_WISP' && s.atmosphere.enabled && s.atmosphere.oxygenAt(x, y) < 0.28) {
      if (e.tick % 15 === 0) { e.hurt(5, '环境缺氧'); emitDiscovery(s.world,'F07',x,y); }
      e.timer = Math.max(e.timer, 10);
    }
    if (!burning && st.burning > 0 && e.kind !== 'FIRE_WISP') this.onNotice?.('BURNING!', x, e.y);
    if (!corroded && st.corroded > 0) this.onNotice?.('CORRODED!', x, e.y);
    if (st.damage) {
      const backdraft = st.damageSource === '火焰' && s.atmosphere.inFlash(e.x, e.y, e.width, e.height);
      e.hurt(st.damage, backdraft ? '环境回燃' : st.damageSource);
    }
    let submerged = 0;
    for (let j = 0; j < e.height; j += 2)
      for (let i = 0; i < e.width; i += 2) {
        const k = (Math.floor(e.y) + j) * s.world.width + Math.floor(e.x) + i;
        if (phase[s.world.mat[k]] === LIQUID) submerged++;
      }
    const liquid = submerged / (Math.ceil(e.width / 2) * Math.ceil(e.height / 2));
    if (e.kind === 'FIRE_WISP') {
      st.burning = 0;
      if (e.fizz > 0) e.fizz--;
      if (e.wet > 10 && !e.fizz) {
        e.fizz = 60;
        e.hurt(9, '环境水汽');
        for (let z = 0; z < 8; z++) {
          const sx = Math.floor(e.x + z),
            sy = Math.floor(e.y - 1 - (z % 3));
          if (
            sx >= 0 &&
            sx < s.world.width &&
            sy >= 0 &&
            sy < s.world.height &&
            s.world.mat[sy * s.world.width + sx] === WATER
          )
            s.brush(sx, sy, 0, STEAM);
          else put(s, sx, sy, STEAM);
        }
        s.chemistry.vaporX=e.x;s.chemistry.vaporY=e.y;
        s.frameEvents.vaporizeCount++;
      }
    }
    if (liquid > .8 && e.kind !== 'arcing_hydra' && e.kind !== 'ballast_lurker' && e.kind !== 'FIRE_WISP') e.air++;
    else e.air = 0;
    if (e.air > 210 && e.air % 25 === 0) e.hurt(3, '环境溺水');
    const coolant = e.kind === 'POWDER_BEETLE' && st.coolantContact;
    const soaked = coolant || st.waterFraction > 0 || e.wet >= 22;
    if (e.kind === 'POWDER_BEETLE' && soaked && !e.burst) {
      if (e.fuse >= 0 && coolant) emitDiscovery(s.world,'D07',x,y);
      e.fuse = -1;
      e.vx *= 0.65;
    }
    if (e.kind === 'POWDER_BEETLE' && st.burning > 0 && !soaked) e.burst = true;
    if (e.dead || e.burst) return;
    const sees = e.engage(!p.dead && d < 137 && visible(this.view, x, y)
      && enemyLineOfSight(s, x, y, p.x + p.width / 2, p.y + p.height / 2), d);
    if (e.response) return stepInteractive(s, p, e, e.response, sees, liquid, this.boltPool, this.onWarning);
    if ((isTactical(e) || predator(e)) && st.stunTicks) e.charge = 0;
    if (!st.stunTicks && !e.onWatch) {
      if (predator(e)) this.specialists.attack(s,p,e,sees,this.onWarning);
      else if (isTactical(e)) this.tactical.attack(s, p, e, sees, this.onWarning, this.biome==='FOUNDRY');
      else if (e.kind === 'OIL_SLIME') {
        if (ground) {
          const hearth = sees && !e.turn && e.timer <= 0 ? slimeHearth(s, e, this.mobs) : 0;
          const dir = hearth || (sees && !e.turn ? side : e.lastSide);
          if (hearth) {
            for (let n = 0; n < 6; n++) put(s, e.x + n, e.y + e.height - 1, OIL);
          }
          const cliff = !blocked(s, e.x + dir * 8, e.y + 5, e.width, e.height);
          if (sees || st.burning) {
            if(sees && !st.burning && e.timer<=0 && e.charge<32) {
              if(!e.charge) this.onWarning?.('hiss',x,y);
              e.charge++; e.aimX=p.x+3; e.aimY=p.y+5; e.vx=dir*0.13;
            } else if (e.timer <= 0) {
              e.charge=0;
              e.vx = st.burning ? (this.rand() < 0.5 ? -1 : 1) * 1.5 : dir * (cliff ? 0.32 : 1);
              e.vy = st.burning ? -2.05 : -1.65;
              e.timer = st.burning ? 12 : 72;
            }
          } else {
            e.charge=0;
            if (cliff) e.lastSide = -dir;
            e.vx = e.lastSide * 0.16;
          }
        }
      } else if (e.kind === 'FIRE_WISP') {
        e.vx =
          e.vx * 0.88 +
          (sees
            ? (d < 60 ? -side : d > 110 ? side : 0) * 0.13
            : Math.sin((e.tick + e.x * 0.5) / 44) * 0.07);
        e.vy = e.vy * 0.86 + (sees ? Math.sign(dy - 8) * 0.055 : 0) + Math.sin(e.tick / 13) * 0.045;
        if (sees && e.timer <= 0) {
          if (++e.charge === 1) this.onWarning?.('aim', x, y);
          e.aimX = p.x + 3;
          e.aimY = p.y + 4;
          if (e.charge >= 36) {
            this.fire(e, dx, dy, true);
            e.timer = 120;
            e.charge = 0;
          }
        } else e.charge = 0;
      } else if (e.kind === 'STONE_TURRET') {
        if (sees && e.timer <= 0) {
          if (++e.charge === 1) this.onWarning?.('aim', x, y);
          const lead = d / 4.6;
          e.aimX = p.x + p.width / 2 + p.vx * lead;
          e.aimY = p.y + p.height / 2 + p.vy * lead;
          if (e.charge >= (e.enrage ? 30 : 48)) {
            this.fire(e, e.aimX - x, e.aimY - y, false);
            e.charge = 0;
            e.timer = e.enrage ? 8 : 70;
          }
        } else e.charge = 0;
      } else if (e.kind === 'MIST_DAMPENER') {
        e.vx = sees && d > 60 ? side * 0.3 : 0;
        if (sees && e.timer <= 0) {
          if (++e.charge === 1) this.onWarning?.('mist', x, y);
          e.aimX = p.x + 3;
          e.aimY = p.y + 4;
          if (e.charge >= 36) {
            mistPulse(s, e, p);
            e.charge = 0;
            e.timer = 105;
          }
        } else e.charge = 0;
      } else {
        if (e.fuse < 0 && sees && !soaked) e.fuse = 150;
        if (e.fuse >= 0) {
          if (e.fuse <= 42 && e.fuse % 7 === 0 && visible(this.view, x, y)) this.onWarning?.('fuse', x, y);
          if (e.fuse % 9 === 0) {
            put(s, e.lastSide > 0 ? e.x - 2 : e.x + e.width + 1, e.y - 2, SPARK);
          }
          if (--e.fuse <= 0) e.burst = true;
          e.vx = (sees && !e.turn ? side : e.lastSide) * 0.95;
        }
      }
      if (sees && !e.turn) e.lastSide = side;
    }
    if (e.kind === 'FIRE_WISP') e.vy -= 0.045 * liquid;
    if (!airborne(e)) {
      e.vy = Math.min(
        5,
        (e.vy + 0.073 - liquid * (e.kind === 'STONE_TURRET' ? 0.04 : 0.105)) * (1 - liquid * 0.12),
      );
      if (ground && !isTactical(e)) e.vx *= 0.89;
    }
    moveEnemy(s, e);
    if (
      !p.dead &&
      Math.abs(dx) < (e.width + p.width) / 2 &&
      Math.abs(dy) < (e.height + p.height) / 2 &&
      e.kind === 'OIL_SLIME'
    )
      p.hurt(5, '油泥怪');
  }
  private waveTick=-1;
  wave(s:SimulationEngine,p:Player,x:number,y:number,r:number){
    this.waveTick=s.ticks;
    if(!s.explosions.transferMomentum)return;
    for(const actor of this.mobs)pushActor(actor,x,y,r,2);
    pushActor(p,x,y,r,3);
  }
  private impact(
    s:SimulationEngine,p:Player,x:number,y:number,r:number,playerDamage:boolean,
  ) {
    if(this.waveTick!==s.ticks)this.wave(s,p,x,y,r);
    let killed=0;
    for (const e of this.mobs) {
      const dx = e.x + e.width / 2 - x,
        dy = e.y + e.height / 2 - y,
        d = Math.hypot(dx, dy);
      if (e.dead || d > r) continue;
      const f = 1 - d / r; /* A wand has already applied its direct/splash damage for this tick. */
      if (playerDamage || e.lastFireballTick !== e.tick) { e.hurt(4 + 25 * f, '环境爆燃'); if(e.dead) killed++; }
      if (s.explosions.transferMomentum && e.kind === 'FROST_MOTH' && f > 0.35) {
        e.gustTicks = 12;
        e.vx += Math.sign(dx) * f * 4;
      }
    }
    if (killed>=4) signal(s,{kind:'chain',value:killed});
    if (playerDamage && !p.dead && Math.hypot(p.x + p.width / 2 - x, p.y + p.height / 2 - y) < r)
      p.hurt(18, '火药甲虫');
  }
  /** Resolve pending chains before spawning pickups; the first fatal cause cannot change. */
  private finish(s: SimulationEngine, p: Player) {
    for (let pass = 0; pass <= this.mobs.length; pass++) {
      releaseReaction(s, this.mobs, p);
      const b = this.mobs.find((e) => e.burst);
      if (!b) break;
      if (!b.dead) b.hurt(1000, '环境自爆');
      b.burst = false;
      const x = b.x + b.width / 2,
        y = b.y + b.height / 2;
      s.explodeFromSpell(Math.floor(x), Math.floor(y), 17, 2.8);
      this.impact(s, p, x, y, 17, true);
      this.blastTick = s.ticks;
    }
    for (const e of this.mobs) {
      while (e.leak > 0) {
        oilScatter(s, e, () => this.rand());
        e.leak--;
      }
      if (!e.dead) continue;
      if (e.brittleExecution) emitDiscovery(s.world,'T07',e.x,e.y);
      admitEnemy(this.deaths, e);
      this.nk++;
      this.onDropGear?.(e.x + e.width / 2, e.y + e.height / 2, e.elite, e);
      if (e.kind === 'OIL_SLIME') oilScatter(s, e, () => this.rand());
      const x = e.x + e.width / 2,
        y = e.y + e.height / 2,
        n = 3 + Math.floor(this.rand() * 4);
      const kind = enemyKillKind(s, e, x, y), breach = kind === 'breach';
      countDeath(s,e,kind,deathCauseOf(e));
      if (breach) this.breachKills++;
      else if (kind === 'backdraft') this.backdraftKills++;
      else if (kind === 'physicalChain') this.physicalChainKills = (this.physicalChainKills ?? 0) + 1;
      this.onKill?.(breach ? 'breach' : e.fatalSource === '环境回燃' ? 'backdraft' :
        e.fatalSource === '环境断链' ? 'chain' : e.brittleExecution ? 'brittle' : 'kill', x, y, deathCauseOf(e));
      if (e.env) {
        if (isInteractive(e.kind) || nativeKind(e.kind)) this.onPhysicalDeath?.(e.kind, kind, e.fatalSource);
        this.ne++;
        this.onEnvironmentReward?.(x, y, breach ? 3 : 2);
        this.onNotice?.(breach ? 'BREACH KILL! +3x GOLD' : 'ENV KILL! +2x GOLD', x, y);
        this.notices.push({ x, y, ttl: 72, text: breach ? 'BREACH KILL! +3x GOLD' : 'ENV KILL! +2x GOLD' });
      }
      const unit = e.kind === 'FIRE_WISP' ? 3 : e.kind === 'STONE_TURRET' ? 2 : 1;
      this.pickups.drop(
        x,
        y,
        n,
        breach ? 3 : e.env,
        Math.max(1, Math.round(unit * (1 + 0.12 * (this.depth - 1)) * (e.elite ? 4 : 1))),
      );
    }
    let live = 0;
    for (const e of this.mobs) if (!e.dead) this.mobs[live++] = e;
    this.mobs.length = live;
  }
  shardContact(x: number, y: number, speed: number, mat: number) {
    if (speed < 1.5 || (mat !== CRYSTAL && mat !== ICE && mat !== ROCK && mat !== STONE)) return false;
    for (const e of this.mobs)
      if (!e.dead && x >= e.x && x < e.x + e.width && y >= e.y && y < e.y + e.height) {
        e.hurt(Math.min(20, speed * (mat === CRYSTAL ? 2.2 : 1.3)), '环境碎片');
        return true;
      }
    return false;
  }
  step(s: SimulationEngine, p: Player, view?: CombatView, biome: BiomeId = 'MINES') {
    this.view = view; this.biome = biome;
    ecology(s, p, biome, this.tick, view);
    this.worldWidth = s.world.width; this.tick++;
    if (s.explosions.count > 0 && this.blastTick !== s.ticks) {
      this.impact(s, p, s.explosions.centerX, s.explosions.centerY, s.explosions.waveRadius, false);
      this.blastTick = s.ticks;
    }
    for (const e of this.mobs) if (!e.dead) {
      preparePhysicalContact(s, e, this.tick, this.onNotice);
      if (nativeKind(e.kind)) nativeThink(s,p,e); else this.think(s, p, e);
    }
    for (const e of this.mobs) if (e.sacBurst) this.tactical.burst(s, e, this.mobs, p);
    this.tactical.advance(s, p); this.specialists.step();
    this.finish(s, p);
    advanceDeaths(this.deaths, s);
    advanceBolts(s, p, this.bolts, this.tick, this.boltPool);
    this.pickups.step(s, p);
    let live = 0;
    for (const n of this.notices) if (--n.ttl > 0) this.notices[live++] = n;
    this.notices.length = live;
  }
  forEachGlow(fn: (x: number, y: number, r: number, g: number, b: number) => void) {
    for (const e of this.mobs) {
      if (e.elite) fn(e.x + e.width / 2, e.y + e.height / 2, 174, 76, 253);
      if (e.kind === 'FIRE_WISP') fn(e.x + 3, e.y + 3, 253, 108, 29);
      else if (e.kind === 'STONE_TURRET' || e.fuse >= 0) fn(e.x + 4, e.y + 3, 183, 59, 18);
    }
    this.pickups.forEachGlow(fn);
    for (const b of this.bolts) if (b.fire) fn(b.x, b.y, 247, 103, 37);
  }
  draw(ctx: CanvasRenderingContext2D, t: number) {
    drawDeaths(this.deaths, ctx, t);
    drawEnemySprites(ctx, t, this.mobs);
    this.tactical.draw(ctx); this.specialists.draw(ctx);
    for (const b of this.bolts) {
      ctx.fillStyle = b.fire ? '#ff973e' : '#c2c3ad';
      ctx.fillRect(Math.floor(b.x), Math.floor(b.y), 2, 1);
    }
    this.pickups.draw(ctx, t);
    for (const e of this.mobs)
      if (e.charge > 0 && !isTactical(e)) {
        const x = e.x + e.width / 2,
          y = e.y + 4;
        ctx.save();
        ctx.strokeStyle = 'rgba(255,89,59,' + (0.22 + (0.55 * e.charge) / 48) + ')';
        ctx.lineWidth = 0.65;
        ctx.setLineDash([2, 2]);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(e.aimX, e.aimY);
        ctx.stroke();
        ctx.restore();
      }
    if (!this.onNotice) drawEnemyNotices(ctx, this.notices, this.worldWidth);
  }
}
