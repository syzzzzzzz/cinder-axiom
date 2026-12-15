import { DungeonActorWake } from './DungeonActorWake';
import { generateBossCathedral } from '../gameplay/BossCathedral';
import { generateMacroTower } from '../gameplay/MacroTower';
import { checkedTimeScale, type TimeScale } from './TimeScale';
import { ProfilerSamples } from '../ui/ProfilerSamples';
import { W, H } from '../core/materials';
import { SimulationEngine } from '../core/SimulationEngine';
import { WizardLab } from '../gameplay/WizardLab';
import { DungeonLab, DEFAULT_DUNGEON_SEED } from '../gameplay/DungeonLab';
import { PuzzleManager } from '../puzzle/PuzzleManager';
import { SandboxTools } from './SandboxTools';
import { Camera2D } from '../render/Camera2D';
import type { GameMode, StartRunOptions } from './GameTypes';
import type { SolutionStep } from '../puzzle/PuzzleTypes';
import { Compendium } from '../progression/Compendium';
import { bindDiscoveries, type DiscoveryId } from '../progression/DiscoverySignals';
import { GameStructures } from './GameStructures';
import type { GridWorld } from '../core/GridWorld';
import { GameLore } from './GameLore';

/** Live mode models. sim.resize replaces world storage; never retain a typed-array view across a scene transition. */
export class GameSession {
  readonly compendium = new Compendium();
  readonly lore = new GameLore(this);
  readonly runDiscoveries = new Set<DiscoveryId>();
  private observedWorld?: GridWorld;
  private stopDiscoveries?: () => void;

  observeDiscoveries() {
    const world = this.sim.world;
    if (this.observedWorld === world) return;
    this.stopDiscoveries?.();
    this.observedWorld = world;
    this.stopDiscoveries = bindDiscoveries(world,id=>{
      if (this.isMenu()) return;
      if (this.isDungeon()) this.runDiscoveries.add(id);
      const lab = this.mode === 'SANDBOX' && document.body.classList.contains('counterfactual-open');
      this.compendium.record(id,lab ? 'LAB' : this.mode);
    }, (x, y, id) => {
      // The authored light bench is opened intentionally. Its validated GI witness is an experiment,
      // not a nearby ambient reaction. A pointer hover alone never confers credit.
      if (this.mode === 'SANDBOX' && this.showcaseId === 17 && id === 'L05') return true;
      if (!this.isWizard()) return false;
      const p = this.wizard.player;
      const dx = x - p.x - p.width / 2, dy = y - p.y - p.height / 2;
      return !p.dead && dx * dx + dy * dy <= 56 * 56;
    });
  }
  readonly actorWake = new DungeonActorWake();
  readonly profiler = new ProfilerSamples();
  sim = new SimulationEngine();
  structures = new GameStructures(this.sim);
  wizard = new WizardLab();
  dungeon = new DungeonLab(this.sim, this.wizard, generateMacroTower, generateBossCathedral);
  puzzle = new PuzzleManager(this.sim);
  sandboxTools = new SandboxTools(this.dungeon);
  installDungeon(world: SimulationEngine, structures: GameStructures, dungeon: DungeonLab) {
    this.sim = world;
    this.structures = structures;
    this.dungeon = dungeon;
    this.wizard = dungeon.wizard;
    this.puzzle = new PuzzleManager(world);
    this.sandboxTools = new SandboxTools(dungeon);
    this.observeDiscoveries();
  }
  readonly menuCamera = new Camera2D();
  readonly metrics = {
    fps: 0,
    activeChunks: 0,
    ticks: 0,
    stepMs: 0,
    thermalMs: 0,
    airflowMs: 0,
    renderMs: 0,
    motionLighting: false,
    paused: true,
    renderer: '不可用',
  };
  mode: GameMode = 'MENU';
  training = false;
  lastPuzzle = 1;
  lastSeed = DEFAULT_DUNGEON_SEED;
  runOptions: StartRunOptions = {};
  loading: symbol | false = false;
  pendingStarter = false;
  sandboxPreset = 12;
  showcaseId = 0;
  pausedByMenu = false;
  qaOpen = false;
  benchmarkActive = false;
  resumeOnClose = false;
  debugBar = false;
  deathShown = false;
  // World-pixel origin and logical size. Both rendering and pointer input use this exact origin (including shake).
  readonly viewport = { x: 0, y: 0, width: W, height: H };
  readonly brush = { pointer: -1, hover: false, x: 0, y: 0 };
  overlayDirty = true;
  requestedIgnition = false;
  readonly demo = { active: false, cursor: 0, steps: [] as SolutionStep[] };
  scriptedCast: { slot: number } | null = null;
  private cameraRate: TimeScale = 1;
  onTimeStateChange?: () => void;
  get timeScale() { return this.cameraRate; }
  setTimeScale(value: number) {
    this.cameraRate = this.isDungeon() && this.dungeon.run.campaign?.daily ? 1 : checkedTimeScale(value);
    this.onTimeStateChange?.();
    return this.cameraRate;
  }
  get paused() {
    return this.metrics.paused;
  }
  set paused(value: boolean) {
    this.metrics.paused = value;
    this.onTimeStateChange?.();
  }
  isDungeon() {
    return this.mode === 'ROGUELIKE';
  }
  isPuzzle() {
    return this.mode === 'PUZZLE';
  }
  isMenu() {
    return this.mode === 'MENU';
  }
  isWizard() {
    return this.isDungeon() || this.training;
  }
}
