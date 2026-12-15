import { hallEffects } from './PactProgression';
import { chestVitality, environmentVitality } from './DungeonResourceRewards';
import { drawRiggingStations, settleParts, stepRigging } from './DungeonRigging';
import { bindAscension, stepAscension } from './Ascension';
import { onDash } from './AscensionPowers';
import { drawLandmarkPlaque } from '../lore/LandmarkPlaque';
import { emitDiscovery } from '../progression/DiscoverySignals';
import { DungeonDiscoveries } from '../progression/DungeonDiscoveries';
import { portalAt, drawCathedralPortals, type generateBossCathedral } from './BossCathedral';
import type { BossCrucible } from './BossCrucible';
import { PhysicalBoss } from './PhysicalBoss';
import { drawEliteTraits } from './EliteTraits';
import { attachDungeonBoss, generateBossHall, isPhysicalBossHall, physicalBossDepth } from './DungeonBossHost';
import { drawChests, drawDungeonExit } from './DungeonExit';
import { convertCrudeSurge } from './CrudeSurge';
import { SimulationEngine } from '../core/SimulationEngine';
import { CRYSTAL, ICE, W, H } from '../core/materials';
import { LightField } from '../render/LightField';
import { Camera2D } from '../render/Camera2D';
import { Contraptions } from './Contraptions';
import { Enemies } from './Enemies';
import { RoguelikeRun } from './RoguelikeRun';
import { JuiceEffects } from '../ui/JuiceEffects';
import { applyMutators } from './Mutators';
import { generateFloor, type FloorLayout } from './WorldGen';
import { DungeonFixtures } from './DungeonFixtures';
import { generateTower, type TowerLayout } from './TowerGen';
import { BIOMES, type BiomeId } from './Biomes';
import { GroundGearPool } from './GroundGear';
import { OptionalRoom } from './OptionalRoom';
import { WizardLab } from './WizardLab';
import { bindSpellCues, physicalNotice, type DungeonCue } from './DungeonAudioCues';
import { drawDungeonPrompt, localContract, dungeonAccidentReport, VaultScene } from './DungeonInteractionPrompt';
import { configureDepthGradient } from './BiomeClimate';
import { BiomeContraptions } from './BiomeContraptions';
import type { LandmarkId } from './Landmarks';
import { DungeonCombat } from './DungeonCombat';
import { drawDungeonFeedback, noteDungeonGold, resetDungeonFeedback, stepDungeonFeedback } from './DungeonFeedback';
export const DEFAULT_DUNGEON_SEED = 'CINDER-AXIOM-01';
type StartOptions = { large: true; direct?: boolean; biomeId?: string; mutatorIds?: readonly string[] };
export class DungeonLab {
  onScrollPicked?: (id: string) => void;
  onAudioCue?: (cue: DungeonCue, x?:number, y?:number) => void;
  triggerDash() {
    if (this.run.state !== 'playing' || !this.wizard.player.triggerDash()) return false;
    onDash(this);
    this.onAudioCue?.('dash',this.wizard.player.x,this.wizard.player.y);
    return true;
  }
  private readonly discoveries = new DungeonDiscoveries();
  readonly juice = new JuiceEffects();
  private breachKills = 0;
  private backdraftKills = 0;
  private trackedBackdraft = 0;
  private trackedChain = 0;
  private chainKills = 0;
  boss?: BossCrucible | PhysicalBoss;
  contraptions?: Contraptions;
  biomeContraptions?: BiomeContraptions;
  get runKillKinds() {
    return { breach: this.breachKills, backdraft: this.backdraftKills, chain: this.chainKills }; }
  readonly run = new RoguelikeRun();
  readonly enemies = new Enemies();
  readonly camera = new Camera2D();
  layout!: FloorLayout;
  tower: TowerLayout | null = null;
  large = false;
  readonly gear = new GroundGearPool(this);
  private cursed?: OptionalRoom;
  private challenge?: OptionalRoom;
  picked = 0;
  private countedKills = 0;
  private countedEnv = 0;
  private countedGold = 0;
  private fixtures!: DungeonFixtures;
  effects: ReturnType<typeof applyMutators> | null = null;
  private readonly opened = new Set<number>();
  constructor(
    readonly sim: SimulationEngine,
    readonly wizard: WizardLab,
    public towerFactory: typeof generateTower | typeof import('./MacroTower').generateMacroTower =
      generateTower,
    public cathedralFactory?: typeof generateBossCathedral,
  ) {}
  start(seed: string, options?: StartOptions) { this.prepareStart(seed, options)(); }
  prepareStart(seed: string, options?: StartOptions) {
    this.breachKills = this.backdraftKills = this.chainKills = 0;
    this.large = !!options;
    this.wizard.reset();
    this.run.start(seed.trim().slice(0, 48) || DEFAULT_DUNGEON_SEED, options);
    if (this.large) this.wizard.wands.startRigKit();
    else this.run.chooseKit(this.wizard.wands, 'oil');
    return (prepared?: TowerLayout) => this.load(false, false, undefined, true, false, prepared);
  }
  private ensureLargeRun() {
    if (!this.large) {
      this.large = true;
      this.wizard.reset();
      this.run.start(this.run.seed || DEFAULT_DUNGEON_SEED, { large: true });
      this.wizard.wands.startRigKit();
    }
  }
  jump(depth: number, biomeId?: string, mutatorIds?: readonly string[], fixture?: LandmarkId) {
    this.ensureLargeRun();
    this.run.debugAssisted = true;
    this.run.jumpToDepth(depth, biomeId, mutatorIds);
    this.load(false, true, fixture, !biomeId && !fixture);
  }
  jumpToBoss() {
    if (!this.cathedralFactory) return false;
    this.ensureLargeRun();
    this.run.debugAssisted = true;
    this.run.jumpToDepth(4, 'FOUNDRY', []);
    this.load(false);
    return true;
  }
  sandboxToggleMutator(id: string) {
    const t = this.tower;
    if (!t || !this.run.toggleCurrentMutator(id)) return false;
    if (id === 'CRUDE_SURGE' && this.run.mutatorIds.includes(id)) {
      convertCrudeSurge(this.sim, t);
    }
    this.effects = applyMutators(this.sim, t, this.run.mutatorIds, this.run.seed + ':' + this.run.floor);
    return true;
  }
  finishStandard() { return this.run.finishStandard(); }
  enterAbyss(prepared?: TowerLayout) {
    if (!this.run.enterAbyss()) return false;
    if (this.boss?.dead && this.run.floor === 5) emitDiscovery(this.sim.world,'D10');
    this.load(true, false, undefined, true, false, prepared);
    return true;
  }
  private load(keepHealth: boolean, test = false, fixture?: LandmarkId, openBoss = !test, annex = false,
    prepared?: TowerLayout) {
    this.biomeContraptions?.dispose(); this.discoveries.floor(keepHealth);
    const p = this.wizard.player, health = p.hp, capacity = p.maxHp, curse = p.cursedVulnerable;
    if (this.large) {
      const sideHall = annex || openBoss && this.run.floor !== 3 && physicalBossDepth(this.run.floor);
      const t = prepared ?? (sideHall ? generateBossHall(this.sim,this.run.seed,this.run.floor) :
        !test && this.run.floor === 4 && this.cathedralFactory ?
        this.cathedralFactory(this.sim,this.run.seed) : this.towerFactory(
          this.sim, this.run.seed, this.run.floor, this.run.biomeId as BiomeId, this.run.mutatorIds, true, fixture,
        ));
      this.tower = this.layout = t; this.sim.enableWorldElectromagnetism();
      this.effects = applyMutators(
        this.sim,
        t,
        isPhysicalBossHall(t.title) ? hallEffects(this.run.mutatorIds) : this.run.mutatorIds,
        this.run.seed + ':' + this.run.floor,
      );
    } else {
      if (this.sim.world.width !== W || this.sim.world.height !== H) this.sim.resize(W, H);
      this.tower = null;
      this.effects = null;
      this.layout = generateFloor(this.sim, this.run.seed, this.run.floor);
    }
    attachDungeonBoss(this);
    const g = this.tower?.grammar, depth = this.run.floor, known = this.run.projectiles;
    this.cursed = this.boss ? undefined : new OptionalRoom(this.sim,this.layout,this.tower,depth,known,
      g?.challengeRoom ? 'cursed' : undefined);
    this.challenge = g?.challengeRoom ? new OptionalRoom(this.sim,this.layout,this.tower,depth,known,
      'breach',g.challengeGate) : undefined;
    this.fixtures = new DungeonFixtures(this.sim.world, this.layout.fixtures ?? []);
    const marks = this.tower?.entities ?? [];
    this.contraptions = new Contraptions(this.sim, marks, this.run.biomeId);
    if (this.tower) this.tower.entities = marks.filter((_, i) => !this.contraptions?.chains.some(c => c.id === i));
    this.biomeContraptions = undefined;
    if (this.tower?.grammar || this.tower?.cathedral) {
      configureDepthGradient(this.sim, this.boss instanceof PhysicalBoss ? 2 : this.run.floor, this.tower.biomeId);
      this.biomeContraptions = new BiomeContraptions(this.sim,this.tower.biomeDevices ?? []);
      this.biomeContraptions.onWarn = () => p.onDangerCue?.('attack');
    }
    this.gear.floor(); DungeonCombat.floor(this);
    this.juice.reset(); this.trackedBackdraft = this.trackedChain = 0;
    this.enemies.reset(
      this.layout.enemies,
      this.run.seed + ':' + this.run.floor,
      this.large ? this.run.floor : 1,
    );
    this.bindCombatNotifications();
    this.countedKills = this.countedEnv = this.countedGold = this.picked = 0;
    this.opened.clear();
    this.wizard.stop(); this.wizard.paint = false;
    const f = test && !this.tower?.macro && !this.tower?.grammar ? this.tower?.testSpot : undefined;
    const spawn = f ?? this.layout.spawn;
    this.wizard.aimX = f?.aimX ?? spawn.x + 28;
    this.wizard.aimY = f?.aimY ?? spawn.y;
    this.perks();
    p.reset(spawn.x, spawn.y);
    p.rogueFairness = true;
    p.floodGates = this.tower?.weakPoints ?? [];
    if (keepHealth) { p.resources.maxHealth = capacity; p.hp = health; p.cursedVulnerable = curse; }
    resetDungeonFeedback(this); stepDungeonFeedback(this, 0);
    if (!annex) this.wizard.wands.restock(); else this.wizard.wands.clearFlight();
    this.camera.snap(this.sim.world, p.x + p.width / 2, p.y + p.height / 2); this.updateWindow();
  }
  bindCombatNotifications() {
    const p = this.wizard.player; bindSpellCues(this);
    bindAscension(this);
    this.sim.explosions.onImpact = (kind, x, y, strength, radius) => {
      this.juice.impact(kind, x, y, strength);
      if (kind === 'blast') {
        this.enemies.wave(this.sim,p,x,y,radius??0);
        p.recordNearbyBlast(x, y, strength);
        this.contraptions?.damageAt(x, y, radius ?? 0, strength);
        this.boss?.blast(x,y,radius ?? 0,strength);
      }
    };
    this.wizard.wands.onNotice = (text, x, y) => {
      if (text === 'WET CRIT!') {
        this.juice.impact('blast',x,y,21);
        this.onAudioCue?.('critArc',x,y);
      }
      this.juice.notify(text, x, y);
    };
    this.enemies.onNotice = (text, x, y) => {
      if (text === 'BREACH KILL! +3x GOLD') {
        this.breachKills++;
        emitDiscovery(this.sim.world,'D01');
        this.juice.impact('breach', x, y, 42);
      }
      this.juice.notify(text, x, y); const cue = physicalNotice(text); if (cue) this.onAudioCue?.(cue,x,y);
    };
    this.enemies.onWarning = k => p.onDangerCue?.(k === 'stone' || k === 'frost' || k === 'hiss' ? k : 'attack');
    this.sim.particles.onShardContact = (x, y, speed, mat) => {
      if (this.enemies.shardContact(x, y, speed, mat)) return true;
      if (
        (mat === CRYSTAL || mat === ICE) &&
        speed > 2 &&
        x >= p.x &&
        x < p.x + p.width &&
        y >= p.y &&
        y < p.y + p.height
      )
        return p.hurt(Math.min(14, speed * 2.5), mat === CRYSTAL ? '高速碎晶' : '冰屑');
      return false;
    };
  }
  updateWindow() {
    const { x, y, width, height } = this.camera;
    if (this.large) this.sim.setActiveWindow(x, y, x + width, y + height);
  }
  private perks() {
    const p = this.wizard.player,
      k = this.run.perks;
    p.fireWard = k.fireWard;
    p.insulated = k.insulated;
    p.staminaMax = k.jetTank ? 135 : 100;
  }
  choose(i: number) {
    const ok = this.run.choose(i, this.wizard.player, this.wizard.wands);
    if (ok) this.perks();
    return ok;
  }
  descend(prepared?: TowerLayout) {
    if (!this.run.descend()) return false;
    this.load(true, false, undefined, true, false, prepared);
    return true;
  }
  step() {
    if (this.run.state !== 'playing') return;
    this.run.tick();
    const p = this.wizard.player;
    const actors = this.enemies.targets, machines = this.contraptions;
    const targets = machines?.targets.length ? [...actors, ...machines.targets] : actors;
    stepRigging(this);
    this.wizard.step(this.sim, this.boss ? [...targets,...this.boss.targets] : targets);
    VaultScene.step(this);
    this.boss?.step(p,this.enemies,this.camera);
    machines?.step(actors);
    this.enemies.step(this.sim, p, this.camera, this.run.biomeId);
    this.backdraftKills += this.enemies.backdraftKills - this.trackedBackdraft;
    this.trackedBackdraft = this.enemies.backdraftKills;
    const chain = this.enemies.physicalChainKills ?? 0;
    this.chainKills += chain - (this.trackedChain ?? 0); this.trackedChain = chain;
    this.gear.step(); DungeonCombat.step(this);
    this.cursed?.step(this.enemies); this.challenge?.step(this.enemies);
    this.effects?.step(this.sim);
    this.fixtures.step(
      this.sim,
      this.camera.x,
      this.camera.y,
      this.run.mutatorIds.includes('PERPETUAL_DARKNESS'),
    );
    p.recoverFromTerrain(this.sim);
    const k = this.enemies.kills - this.countedKills,
      env = this.enemies.envKills - this.countedEnv,
      g = this.enemies.gold - this.countedGold;
    if (k || g) {
      this.run.addLoot(g, k, env);
      this.countedKills += k;
      this.countedEnv += env;
      this.countedGold += g;
      this.picked += g;
      environmentVitality(this, env);
    }
    stepAscension(this);
    stepDungeonFeedback(this, g);
    this.discoveries.observe(this.sim.world,p,this.tower);
    if (p.dead) {
      this.wizard.stop();
      this.juice.die(150);
      this.run.die();
    }
    this.camera.follow(this.sim.world, p.x + p.width / 2, p.y + p.height / 2);
  }
  get bossPortal() {
    return this.boss?.dead && this.tower?.cathedral ? portalAt(this.tower.cathedral,this.wizard.player) : undefined;
  }
  get overExit() {
    if (this.run.state !== 'playing') return false;
    if (this.boss) return !!this.bossPortal;
    const p = this.wizard.player,
      e = this.layout.exit;
    return !p.dead && p.x < e.x + e.width && p.x + p.width > e.x &&
      p.y < e.y + e.height && p.y + p.height > e.y;
  }
  get contract() {
    if (localContract(this.wizard.player,this.cursed)) return this.cursed;
    if (localContract(this.wizard.player,this.challenge) || this.challenge?.state === 'ready') return this.challenge;
    return this.cursed;
  }
  get nearContract() {
    return this.run.state === 'playing' && Boolean(localContract(this.wizard.player,this.contract));
  }
  get chestNearby() {
    if (this.run.state !== 'playing' || !this.tower?.chests) return -1;
    const p = this.wizard.player;
    return this.tower.chests.findIndex(
      (q, i) => i !== this.cursed?.chestIndex && i !== this.challenge?.chestIndex && !this.opened.has(i) &&
        Math.hypot(q.x - p.x - 3, q.y - p.y - 6) < 18,
    );
  }
  enter() {
    if (this.gear.nearby?.beacon) return this.gear.collect();
    if (this.boss instanceof PhysicalBoss && this.boss.supply(this.wizard.player)) return true;
    if (!this.overExit) {
      const contract = this.contract;
      if (contract && this.nearContract) {
        return contract.use(this.enemies, (gold) => {
          if (contract.variant === 'cursed') {
            this.discoveries.curseFromChest(this.wizard.player);
            this.gear.cursedWand(contract.pos.x, contract.pos.y);
          }
          const scroll = contract.scroll;
          if (scroll && !this.run.projectiles.includes(scroll)) {
            this.run.projectiles.push(scroll);
            this.onScrollPicked?.(scroll);
          }
          this.run.addLoot(gold, 0, 0);
          this.picked++;
          this.onAudioCue?.('chest',this.wizard.player.x,this.wizard.player.y);
        });
      }
      if (VaultScene.nearby(this)) return VaultScene.collect(this);
      const { x, y } = this.wizard.player;
      if (this.biomeContraptions?.usePressure(x + 3, y + 6)) return true;
      const index = this.chestNearby;
      if (index < 0) return this.gear.nearby ? VaultScene.collect(this) : false;
      this.opened.add(index);
      const chest = this.tower?.chests[index];
      this.onAudioCue?.('chest',chest?.x ?? this.wizard.player.x,chest?.y ?? this.wizard.player.y);
      const tower = this.tower;
      const room = tower?.grammar?.secretRoom ?? (tower?.macro ? tower.rooms[tower.macro.secret] : undefined);
      if (room && chest && chest.x >= room.x && chest.y >= room.y &&
        chest.x < room.x + room.width && chest.y < room.y + room.height) this.gear.treasure(chest.x,chest.y);
      chestVitality(this, chest, this.opened.size === 1);
      const reward = 8 + this.run.floor * 2;
      this.run.addLoot(reward, 0, 0); noteDungeonGold(this, reward);
      this.picked++;
      return true;
    }
    this.wizard.stop();
    if (this.large && this.run.floor === 3 && !this.boss) {
      this.load(true, false, undefined, true, true); return true;
    }
    if (!this.run.reachExit(this.wizard.player, this.wizard.wands.slots[0]?.rig !== undefined)) return false;
    settleParts(this); return true;
  }
  light(field: LightField) {
    const firstLight = this.run.floor === 1 && !this.run.mutatorIds.includes('PERPETUAL_DARKNESS');
    this.wizard.light(field, false, firstLight);
    if(this.tower?.plaque)field.emit(this.tower.plaque.x,this.tower.plaque.y,45,26,9);
    this.contraptions?.light(field);
    this.biomeContraptions?.light(field);
    this.fixtures.light(field, this.sim.ticks, this.run.mutatorIds.includes('PERPETUAL_DARKNESS'));
    this.enemies.forEachGlow((x, y, r, g, b) => field.emit(x, y, r, g, b));
    if (this.boss) { this.boss.light(field); return; }
    const e = this.layout.exit,
      x = (e.x + e.width / 2) | 0,
      y = (e.y + e.height / 2) | 0,
      final = this.run.floor === 4;
    field.emit(x, y, final ? 255 : 109, final ? 185 : 66, final ? 48 : 238);
    field.emit(x - 2, y + 3, final ? 235 : 77, final ? 141 : 62, final ? 39 : 225);
    field.emit(x + 2, y - 3, final ? 255 : 106, final ? 206 : 64, final ? 67 : 224);
    this.tower?.chests?.forEach((q, i) => {
      if (!this.opened.has(i)) field.emit(q.x, q.y, 212, 146, 57);
    });
  }
  get ambient() {
    if (this.run.mutatorIds.includes('PERPETUAL_DARKNESS')) return .04;
    const base = this.tower ? BIOMES[this.tower.biomeId].ambient : .29;
    return this.run.floor === 1 ? Math.max(.31, base + .035) : base;
  }
  release() {
    this.wizard.player.rogueFairness = false;
    this.wizard.player.floodGates = [];
    this.wizard.stop();
    this.enemies.onNotice = this.enemies.onWarning = undefined;
    this.wizard.wands.onNotice = undefined;
    this.sim.particles.onShardContact = undefined;
    this.sim.explosions.onImpact = undefined;
    this.effects = null;
    this.contraptions = undefined;
    this.biomeContraptions?.dispose();
    this.biomeContraptions = undefined;
    this.boss = undefined; this.cursed = this.challenge = undefined;
    this.tower = null; this.opened.clear(); this.juice.reset();
    this.enemies.reset([]); this.fixtures = undefined!;
    this.layout = undefined!; resetDungeonFeedback(this);
  }
  accidentReport() { return dungeonAccidentReport(this); }
  draw(c: CanvasRenderingContext2D, aim: boolean, t: number, ox = this.camera.x, oy = this.camera.y) {
    c.clearRect(0, 0, this.camera.width, this.camera.height);
    c.save();
    c.translate(-ox, -oy);
    this.fixtures.draw(c, t, ox, oy, this.run.mutatorIds.includes('PERPETUAL_DARKNESS'));
    this.wizard.draw(c, aim, t, false, false);
    this.enemies.draw(c, t); drawEliteTraits(c,this.enemies.audioTargets);
    this.contraptions?.draw(c);
    this.biomeContraptions?.draw(c);
    drawRiggingStations(this, c); this.gear.draw(c); DungeonCombat.draw(this,c);
    if(this.tower?.plaque)drawLandmarkPlaque(c,this.tower.plaque);
    this.cursed?.draw(c); this.challenge?.draw(c);
    drawChests(c,this.tower?.chests,this.opened,this.cursed?.chestIndex,this.challenge?.chestIndex);
    if (this.boss && this.tower?.cathedral) {
      this.boss.draw(c);
      if (this.boss.dead) drawCathedralPortals(c,this.tower.cathedral,t,this.run.floor===4);
    } else drawDungeonExit(c,this.layout.exit,this.run.floor,t);
    drawDungeonPrompt(this,c,ox,oy);
    this.juice.draw(c, ox, oy, this.camera.width, this.camera.height);
    drawDungeonFeedback(this,c,ox,oy);
    const pulse = this.wizard.player.heartbeat;
    if (pulse > 0) this.juice.heartbeat(c, ox, oy, this.camera.width, this.camera.height, pulse);
    c.restore();
  }
}
