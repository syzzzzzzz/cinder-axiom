import { weaponHit } from './WeaponHitReaction';
import { nativeStats, nativeHit } from './enemies/AbyssNativeEnemies';
import { interactiveStats, initialResponse, isInteractive,
  type ResponseState } from './enemies/BiomeInteractiveEnemies';
import { reactToHit, rigImpact, resonance } from './enemies/InteractiveHits';
import type { Rig } from './ModularWeapons';
import { rollElite, eliteScale, type Trait } from './EliteTraits';
import { classifyPhysicalHit, physicalCritical, type Critical } from './PhysicalCriticals';
import { emitBattleDamage, markWeaponContact } from './BattleMarks';
import { StainComponent } from './Stains';
import type { EnemyKind as Kind, EnemySpawn } from './WorldGen';
export const enemyStats: Record<Kind, [number, number, number]> = {
  ...interactiveStats, ...nativeStats,
  ARC_DRONE: [10,7,42], GAS_STALKER: [9,8,52], ICE_CHARGER: [12,8,74],
  PRISM_TURRET: [11,12,72], CRYSTAL_SPIRIT: [8,9,36],
  MASON_GOLEM: [12, 13, 135],
  FROST_MOTH: [11, 7, 75],
  ACID_CARRIER: [11, 8, 90],
  MIST_DAMPENER: [8, 8, 32],
  OIL_SLIME: [8, 7, 25],
  FIRE_WISP: [7, 7, 18],
  STONE_TURRET: [10, 12, 48],
  POWDER_BEETLE: [8, 6, 15],
};

/** Mutable per-enemy state. Position and extents are in world pixels, velocity in pixels per tick. */
export class Enemy {
  declare birthHp?: number;
  declare crust?: number;
  declare glazed?: boolean;
  declare focus?: number;
  declare vendetta?:boolean;
  declare beam?: number;
  declare bend?: number;
  declare beamAngle?: number;
  readonly combatant = true;
  encounter?: number;
  onWatch = false;
  static atSpawn(spawn: EnemySpawn & { elite?: boolean }, depth: number, seed?: number) {
    const e = new Enemy(spawn.kind, spawn.x, spawn.y, !!spawn.elite, depth, seed);
    if (e.secondaryTrait) e.onWatch = true;
    if (spawn.encounter !== undefined) {
      e.encounter = spawn.encounter;
      e.onWatch = true;
      // The first scouts are deliberately lighter than their later-foundry counterparts.
      if (depth === 1 && spawn.encounter < 2 && !spawn.elite)
        e.hp = Math.min(e.hp, spawn.encounter === 0 ? 28 : 46);
    }
    e.maxHp=e.hp;
    return e;
  }
  /** Stop distant patrols wandering out of their pack, not gravity, stains, or blast impulses. */
  engage(inSight: boolean, distance: number) {
    if (this.onWatch && (this.flash || this.stains.burning || this.lastPlayerHitTick >= 0 ||
        (inSight && distance < (this.encounter === 0 ? 56 : 124)))) this.onWatch = false;
    return inSight && !this.onWatch;
  }
  readonly width: number;
  readonly height: number;
  hp: number;
  maxHp: number;
  declare impactReady?: number;
  readonly stains = new StainComponent();
  vx = 0;
  vy = 0;
  timer = 0;
  fuse = -1;
  tick = 0;
  air = 0;
  leak = 0;
  burst = false;
  env = false;
  charge = 0;
  lastSide = 1;
  flash = 0;
  aimX = 0;
  aimY = 0;
  lastPlayerHitTick = -1;
  lastFireballTick = -1;
  fizz = 0;
  sacBurst = false;
  gustTicks = 0;
  enrage = false;
  turn = 0;
  fatalSource = '';
  fatalProjectile?: string;
  brittleExecution = false;
  wetConductor = false;
  magneticAnchorTicks = 0;
  lastFluxHit = -100;
  lastCriticalTick = -100;
  declare response?: ResponseState;
  declare clueMultiplier?: (source: string) => number;
  onRigImpact(rig: Rig) { rigImpact(this, rig); }
  onShock() { resonance(this); }
  onMagnet() {
    if (this.response?.kind === 'acid_drip_leech') this.response.crash = true;
  }
  onCritical?: (kind: Critical) => void;
  readonly trait?: Trait;
  declare readonly secondaryTrait?: Trait;
  declare readonly tarSac?: { left: number; ready: number };
  mercuryStock = 0;
  hasTrait(t: Trait) {
    return this.trait === t || this.secondaryTrait === t;
  }
  get magneticArmor() {
    return this.kind === 'mag_lev_hammerguard' || this.kind === 'acid_drip_leech' ||
      this.hasTrait('法拉第铁甲') || this.kind === 'STONE_TURRET' || this.kind === 'MASON_GOLEM';
  }
  constructor(
    readonly kind: Kind,
    public x: number,
    public y: number,
    readonly elite = false,
    depth = 1,
    seed?: number,
  ) {
    if (isInteractive(kind)) this.response = initialResponse(kind);
    const [w, h, hp] = enemyStats[kind];
    if (elite) {
      const { core, second } = rollElite(x, y, depth, seed, kind);
      this.trait = core;
      if (second) this.secondaryTrait = second;
      if (this.hasTrait('电解水银核')) this.mercuryStock = 12;
      if (second === '焦油囊') this.tarSac = { left: 9, ready: 0 };
    }
    this.width = w + (elite ? 2 : 0);
    this.height = h + (elite ? 2 : 0);
    this.hp = Math.round(hp * (1 + 0.12 * (depth - 1)) * (elite ? 1.75 : 1));
    this.maxHp=this.hp;
    if(kind==='molten_silica_form') this.birthHp=this.hp;
  }
  get wet() {
    return this.stains.wet;
  }
  get dead() {
    return this.hp <= 0;
  }
  hitAt(x: number, y: number, n: number, source: string, projectile?: string, vx?: number, vy?: number) {
    if (this.dead || n<=0) return;
    const prior=this.hp; this.maxHp??=prior; this.onWatch=false;
    const dx = x - this.x - this.width / 2, dy = y - this.y - this.height * 0.48;
    if (this.kind === 'ACID_CARRIER' && n >= 25 && dy <= 0 && dx * dx + dy * dy <= (this.width * 0.42) ** 2) {
      this.sacBurst = true;
      this.hurt(this.hp + n, source, projectile);
    } else this.hurt(n, source, projectile, dx * this.lastSide >= 0);
    weaponHit(this,prior,x,y,projectile,vx,vy);
  }
  hurt(n: number, source: string, projectile?: string, front = true) {
    if (this.dead || n <= 0) return;
    n=nativeHit(this,n,source);
    if (this.dead || n<=0) return;
    const direct = !source.startsWith('环境') && !['电击', '火焰', '熔岩', '腐蚀'].includes(source);
    const hit = direct ? (projectile ?? source) : source;
    if (this.response) {
      n = reactToHit(this, this.response, n, hit, direct, front);
      if (this.dead || n <= 0) return;
    }
    if (this.clueMultiplier) n *= this.clueMultiplier(hit);
    if (hit === 'FIREBALL' || (source === '环境爆燃' && projectile === 'FIREBALL'))
      this.lastFireballTick = this.tick;
    if (direct) this.lastPlayerHitTick = this.tick;
    if (this.kind === 'FIRE_WISP' && ['FIREBALL', '火焰', '熔岩'].includes(hit)) return;
    if (this.kind === 'MASON_GOLEM' &&
      ['环境铝热剂', 'THERMITE_LANCE', 'THERMITE', '腐蚀', 'ACID_FLASK', '环境酸囊'].includes(hit)) n *= 1.8;
    if (this.kind === 'FROST_MOTH' && ['FIREBALL', '火焰', '环境回燃', '熔岩'].includes(hit)) n *= 2;
    const category = classifyPhysicalHit(source, projectile);
    if (this.trait) n *= eliteScale(this, category, direct && !!projectile);
    const crit = physicalCritical(this.stains, category,
      this.wetConductor, this.magneticAnchorTicks > 0, this.magneticArmor);
    const fracture = Math.max(crit === '碎裂暴击' ? 2 : 1, this.stains.physicalScale(source, projectile));
    n *= fracture;
    if (crit === '爆燃暴击') n *= 1.7;
    if (crit === '感电暴击' && source !== 'WET_CRIT') n *= this.wet > 15 && projectile ? 1.2 : 1.8;
    if (crit === '涡流过载') n *= 2.2;
    if (crit) this.onCritical?.(crit);
    if (this.kind === 'STONE_TURRET') {
      if (!this.enrage && hit === 'SPARK_BOLT') n *= 0.3;
      if (source === '腐蚀' || hit === 'ACID_FLASK') {
        this.enrage = true;
        n *= 2;
      }
    }
    if (this.kind === 'OIL_SLIME') {
      this.leak++;
      if (source === '火焰' || hit === 'FIREBALL') n *= 2.5;
    }
    if (
      this.kind === 'POWDER_BEETLE' &&
      (n >= 14 ||
        ['FIREBALL', 'CHAIN_LIGHTNING', '电击', '火焰', '熔岩', '环境电弧', '环境爆燃'].includes(hit))
    )
      this.burst = true;
    const priorHp = this.hp;
    this.hp = Math.max(0, this.hp - n);
    emitBattleDamage(this, priorHp - this.hp, source, !!crit);
    if(source==='踢击') {
      const speed=Math.hypot(this.vx,this.vy)||1;
      markWeaponContact(this,this.x+this.width/2,this.y+this.height/2,
        this.vx/speed,this.vy/speed,priorHp-this.hp,this.dead);
    }
    this.flash = 4;
    if (this.dead) {
      this.env = !direct;
      this.fatalSource = source;
      this.fatalProjectile = projectile;
      this.brittleExecution = fracture === 2;
    }
  }
}
