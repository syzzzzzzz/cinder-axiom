import { inIntro } from '../ui/DialogueDirector';
import { thermalStatus } from './BrowserThermal';
import type { BootCalibration } from './BootCalibration';
import type { GameSession } from './GameSession';
import type { GameHud } from './GameHud';
import type { SceneView } from './SceneView';
import type { GameAudio } from './GameAudio';
import type { GameMode, PublicState, StarterKitId, StartRunOptions } from './GameTypes';
import type { RuntimeActions } from './RuntimeActions';
import type { PerformanceRuntime } from './PerformanceRuntime';
import type { LabRuntime } from './LabRuntime';
import type { SimulationEngine } from '../core/SimulationEngine';
import type { MusicEngine } from '../audio/MusicEngine';
import * as ui from '../ui/HUD';
import type { WizardLab } from '../gameplay/WizardLab';
import type { DungeonLab } from '../gameplay/DungeonLab';
import type { PuzzleManager } from '../puzzle/PuzzleManager';
import { verifyAllPuzzles } from '../puzzle/PuzzleVerifier';
import { LANDMARK_BIOMES, type LandmarkId } from '../gameplay/Landmarks';
import { stepMenuScene } from '../ui/MenuScene';
import { pulseShowcase } from '../ui/Presets';
import { paintWorldLine } from './SandboxTools';
import { gameState } from './RuntimeSnapshot';
import { atmosphereMetrics } from './PhysicsMetrics';
type LightingBackend = 'auto' | 'legacy' | 'rc' | 'split';
type LiveLighting = ReturnType<SceneView['lightingState']>;
type GpuNumbers = {
  gpuTimingSupported: boolean;
  jfaSdfMs: number | null;
  rcTraceMs: number | null;
  rcMergeMs: number | null;
  rcResolveMs: number | null;
  bloomCompositeMs: number | null;
  gpuTotalMs: number | null;
  cpuSubmitMs: number | null;
};
type DebugMetrics = GpuNumbers & {
  gpu: ReturnType<SceneView['getGpuMetrics']>;
  graphics: ReturnType<SceneView['getRendererInfo']>;
  fps: number;
  performance: ReturnType<PerformanceRuntime['snapshot']>;
  sleepingChunkRatio: number;
  simMs: number;
  thermalMs: number;
  thermalBackend: ReturnType<typeof thermalStatus>;
  airflowMs: number;
  renderMs: number;
  lighting: LiveLighting;
  multiBounceGI: boolean;
  timeScale: number;
  probes: ReturnType<SceneView['probes']['snapshot']>;
  laboratory: ReturnType<LabRuntime['snapshot']>;
  atmosphere: ReturnType<typeof atmosphereMetrics>;
  optical: ReturnType<SceneView['getOpticalMetrics']>;
  physicsFields: {
    thermalUpdatedCells: number;
    airflowGridWidth: number;
    airflowGridHeight: number;
  };
  worldWidth: number;
  worldHeight: number;
  activeChunks: number;
  activeParticles: number;
  activeEnemies: number;
  mode: GameMode;
  depth: number | null;
  biomeId: string | null;
  activeMutators: readonly string[];
  playerHp: number | null;
  puzzleState: unknown;
  activeAudioNodes: number;
  audio: {
    state: string;
    track: ReturnType<MusicEngine['snapshot']>;
    bgmVolume: number;
    sfxVolume: number;
    uiVolume: number;
    muted: boolean;
    renderedEvents: number;
  };
};
declare global {
  interface Window {
    __MININOITA__: {
      sim: SimulationEngine;
      metrics: {
        fps: number;
        activeChunks: number;
        ticks: number;
        paused: boolean;
        renderer: string;
      };
      wizard: WizardLab;
      dungeon: DungeonLab;
      puzzle: PuzzleManager;
    };
    __DEBUG_METRICS__: DebugMetrics;
    __GAME_API__: {
      setMode(mode: GameMode | string): PublicState | Promise<PublicState>;
      startRoguelike(seed?: string, options?: StartRunOptions): Promise<PublicState>;
      chooseStarter(kit: StarterKitId): boolean;
      jumpToDepth(depth: number, biomeId?: string, mutatorIds?: string[]): PublicState;
      spawnLandmark(id: string): PublicState;
      jumpToBoss(): PublicState;
      getState(): PublicState;
      getMapValidationReport(): NonNullable<NonNullable<GameSession['dungeon']['tower']>['validation']> | null;
      getTimeScale(): number;
      getMusicLibrary: GameAudio['getMusicLibrary'];
      previewMusicCue: GameAudio['previewMusicCue'];
      returnToAutoMusic: GameAudio['returnToAutoMusic'];
      setMusicState: GameAudio['setMusicState'];
      testSfxCombo: GameAudio['testSfxCombo'];
      setTimeScale(scale: number): number;
      getProbes(): ReturnType<SceneView['probes']['snapshot']>;
      getCompendium(): ReturnType<GameSession['compendium']['snapshot']>;
      exportProbeCSV(): string;
      openCounterfactualLab(preset?: number, seed?: string): ReturnType<LabRuntime['snapshot']>;
      getCounterfactualLab(): ReturnType<LabRuntime['snapshot']>;
      setLabFactor(key: Parameters<LabRuntime['setFactor']>[0], enabled: boolean): ReturnType<LabRuntime['snapshot']>;
      rerunCounterfactualLab(): ReturnType<LabRuntime['snapshot']>;
      loadPuzzle(index: number): PublicState;
      loadPreset(id: string | number): PublicState;
      paintWorldLine(
        mat: string | number,
        x1: number,
        y1: number,
        x2: number,
        y2: number,
        radius: number,
      ): boolean;
      castSpellAtWorld(wx: number, wy: number): boolean;
      toggleDebugBar(show?: boolean): boolean;
      getLightingState(): LiveLighting;
      setMultiBounceGI(enabled: boolean): boolean;
      setJfaAcceleration(enabled: boolean): LiveLighting;
      setLightingBackend(backend: LightingBackend): LiveLighting;
      setLightingSplit(fraction: number): LiveLighting;
      setLightingCascade(index: number): LiveLighting;
      stepTicks(n: number): PublicState;
      setPaused(paused: boolean): boolean;
      triggerShowcase(): boolean;
      triggerBreachDemo(): boolean;
      demoPuzzle(): boolean;
      getAtmosphereMetrics(): ReturnType<typeof atmosphereMetrics>;
      setAtmosphereEnabled(enabled: boolean): boolean;
      getOpticalMetrics(): ReturnType<SceneView['getOpticalMetrics']>;
      getGpuMetrics(): ReturnType<SceneView['getGpuMetrics']>;
      getRendererInfo(): ReturnType<SceneView['getRendererInfo']>;
      setAdaptiveQuality(mode: 'auto' | 'highest' | 'eco'): ReturnType<PerformanceRuntime['snapshot']>;
      setStructuralPhysics(enabled:boolean): ReturnType<GameSession['structures']['snapshot']>;
      getStructureState(): ReturnType<GameSession['structures']['snapshot']>;
      setLiquidReflections(enabled:boolean): number;
      getLiquidReflectionSteps(): number;
      getPerformanceState(): ReturnType<PerformanceRuntime['snapshot']>;
      runBootBenchmark: BootCalibration['run'];
      runStressTest: BootCalibration['runStress'];
      getHardwareProfile: BootCalibration['getHardwareProfile'];
      getProfiler(): ReturnType<GameSession['profiler']['snapshot']>;
      resetProfiler(): void;
      verifyAllPuzzles: typeof verifyAllPuzzles;
    };
  }
}
/** Installs live diagnostics and deterministic QA commands on the window; explicit world-space API, no camera-relative coordinates. */
export function installDebugBridge(
  session: GameSession,
  hud: GameHud,
  view: SceneView,
  audio: GameAudio,
  actions: Pick<
    RuntimeActions,
    | 'setMode'
    | 'startRoguelike'
    | 'jumpDepth'
    | 'loadPuzzle'
    | 'loadPreset'
    | 'toggleDebugBar'
    | 'tick'
    | 'toggle'
    | 'demoPuzzle'
  >,
  lab: LabRuntime,
  chooseStarter: (kit: StarterKitId) => boolean,
  jumpToBoss: () => PublicState,
  performanceRuntime: PerformanceRuntime,
  boot: BootCalibration,
) {
  const noMutators: readonly string[] = [];
  window.__MININOITA__ = {
    get sim() { return session.sim; },
    metrics: session.metrics,
    get wizard() { return session.wizard; },
    get dungeon() { return session.dungeon; },
    get puzzle() { return session.puzzle; },
  };
  function triggerBreachDemo() {
    const tower = session.isDungeon() ? session.dungeon.tower : null,
      spot = tower?.testSpot;
    if (session.dungeon.run.campaign?.daily || !spot || session.dungeon.run.state !== 'playing') {
      ui.get('jumpStatus').textContent = '先空降到一个生态的测试点。';
      return false;
    }
    const player = session.wizard.player;
    if (Math.hypot(player.x - spot.x, player.y - spot.y) > 22) {
      ui.get('jumpStatus').textContent = '离测试台太远，请先重新空降。';
      return false;
    }
    session.scriptedCast = { slot: session.wizard.wands.selected };
    session.dungeon.run.debugAssisted = true;
    session.wizard.aimX = spot.aimX;
    session.wizard.aimY = spot.aimY;
    ui.get('jumpStatus').textContent = '已向薄弱楼板发射火球。';
    return true;
  }
  ui.get<HTMLButtonElement>('testFireball').onclick = () => {
    if (triggerBreachDemo() && session.paused) actions.toggle();
  };
  function paintApi(
    mat: string | number,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    radius: number,
  ) {
    if (session.isDungeon()) {
      const ok = session.sandboxTools.paintLine(mat, x1, y1, x2, y2, radius);
      hud.hub.setSandboxed(session.dungeon.run.isSandboxed);
      return ok;
    }
    if (session.mode === 'SANDBOX') return paintWorldLine(session.sim, mat, x1, y1, x2, y2, radius);
    if (
      session.isPuzzle() &&
      typeof mat === 'string' &&
      Object.hasOwn(session.puzzle.remaining, mat)
    )
      return !!session.puzzle.toolLine(
        mat as Parameters<typeof session.puzzle.toolLine>[0],
        x1,
        y1,
        x2,
        y2,
        radius,
      );
    return false;
  }
  function castSpellAtWorld(wx: number, wy: number) {
    if (
      !session.isWizard() ||
      session.isDungeon() && !!session.dungeon.run.campaign?.daily ||
      session.pausedByMenu ||
      session.wizard.player.dead ||
      (session.isDungeon() && session.dungeon.run.state !== 'playing') ||
      !Number.isFinite(wx) ||
      !Number.isFinite(wy) ||
      wx < 0 ||
      wy < 0 ||
      wx >= session.sim.world.width ||
      wy >= session.sim.world.height
    )
      return false;
    session.wizard.aimX = wx;
    session.wizard.aimY = wy;
    session.wizard.fireTap = true;
    return true;
  }
  function stepTicks(n: number): PublicState {
    if (inIntro() || session.pendingStarter || session.loading ||
        session.isDungeon() && session.dungeon.run.campaign?.daily)
      return gameState(session);
    if (!Number.isSafeInteger(n) || n < 0 || n > 2000)
      throw new RangeError('步进数量必须是 0–2000 的整数。');
    if (session.isPuzzle() && n > 0) session.puzzle.start();
    for (let i = 0; i < n; i++) {
      if (
        (session.isDungeon() && session.dungeon.run.state !== 'playing') ||
        (session.isPuzzle() && session.puzzle.status !== 'running')
      )
        break;
      if (session.isMenu()) stepMenuScene(session.sim);
      if (session.isMenu()) {
        session.sim.step();
        session.metrics.ticks = session.sim.ticks;
      } else actions.tick();
    }
    if (session.isPuzzle() && session.paused && session.puzzle.status === 'running')
      session.puzzle.pause();
    session.viewport.x = session.isDungeon() ? session.dungeon.camera.x : 0;
    session.viewport.y = session.isDungeon() ? session.dungeon.camera.y : 0;
    view.invalidateDisplay();
    audio.flushAudio(performance.now(), n !== 0);
    return gameState(session);
  }
  window.__GAME_API__ = {
    getMusicLibrary: audio.getMusicLibrary,
    previewMusicCue: audio.previewMusicCue,
    returnToAutoMusic: audio.returnToAutoMusic,
    setMusicState: audio.setMusicState,
    testSfxCombo: audio.testSfxCombo,
    getTimeScale: () => session.timeScale,
    setTimeScale: (scale) => session.dungeon.run.campaign?.daily ? session.timeScale : session.setTimeScale(scale),
    getProbes: () => view.probes.snapshot(),
    getCompendium: () => session.compendium.snapshot(),
    exportProbeCSV: () => view.probes.toCSV(),
    openCounterfactualLab(preset, seed) { lab.enter(preset, seed); return lab.snapshot(); },
    getCounterfactualLab: () => lab.snapshot(),
    setLabFactor(key, enabled) { lab.setFactor(key, enabled); return lab.snapshot(); },
    rerunCounterfactualLab() { lab.rerun(); return lab.snapshot(); },
    setMode: actions.setMode,
    setPaused(paused) {
      if (session.paused !== paused) actions.toggle();
      return session.paused;
    },
    triggerShowcase: () => !session.dungeon.run.campaign?.daily && pulseShowcase(session.sim, session.showcaseId),
    triggerBreachDemo,
    demoPuzzle() {
      if (!session.isPuzzle()) return false;
      actions.demoPuzzle();
      return true;
    },
    getGpuMetrics: view.getGpuMetrics,
    getOpticalMetrics: view.getOpticalMetrics,
    getAtmosphereMetrics: () => atmosphereMetrics(session.sim),
    setAtmosphereEnabled(enabled) {
      if (typeof enabled !== 'boolean') throw new TypeError('气体模拟必须设为布尔值。');
      if (session.isPuzzle() || session.dungeon.run.campaign?.daily) return false;
      session.sim.atmosphere.enabled = enabled;
      return enabled;
    },
    getRendererInfo: view.getRendererInfo,
    setAdaptiveQuality: performanceRuntime.setMode,
    getPerformanceState: performanceRuntime.snapshot,
    runBootBenchmark: boot.run,
    runStressTest: boot.runStress,
    getHardwareProfile: boot.getHardwareProfile,
    setStructuralPhysics(enabled) {
      if(typeof enabled!=='boolean')throw new TypeError('结构物理须为布尔值。');
      if(session.isPuzzle() || session.isMenu() || session.dungeon.run.campaign?.daily)
        return session.structures.snapshot();
      session.structures.bind(enabled);
      return session.structures.snapshot();
    },
    getStructureState: () => session.structures.snapshot(),
    setLiquidReflections: view.setReflections,
    getLiquidReflectionSteps: view.reflectionSteps,
    getProfiler: () => session.profiler.snapshot(),
    resetProfiler: () => session.profiler.reset(),
    startRoguelike: actions.startRoguelike,
    chooseStarter,
    jumpToDepth: actions.jumpDepth,
    jumpToBoss,
    spawnLandmark(id) {
      if (!Object.hasOwn(LANDMARK_BIOMES, id)) throw new RangeError('未知跨层地标。');
      const fixture = id as LandmarkId;
      const depth = session.isDungeon() ? session.dungeon.run.floor : 1;
      return actions.jumpDepth(depth === 4 ? 3 : depth, LANDMARK_BIOMES[fixture], [], fixture);
    },
    getState: () => gameState(session),
    getMapValidationReport: () => session.dungeon.tower?.validation ?? null,
    loadPuzzle: actions.loadPuzzle,
    loadPreset: actions.loadPreset,
    paintWorldLine: paintApi,
    castSpellAtWorld,
    toggleDebugBar: actions.toggleDebugBar,
    getLightingState: view.lightingState,
    setMultiBounceGI: view.setMultiBounceGI,
    setJfaAcceleration: view.setJfaAcceleration,
    setLightingBackend(backend) {
      if (backend !== 'auto' && backend !== 'legacy' && backend !== 'rc' && backend !== 'split')
        throw new RangeError('未知光照后端。');
      view.setLightingBackend(backend);
      return view.lightingState();
    },
    setLightingSplit(fraction) {
      if (!Number.isFinite(fraction) || fraction < 0 || fraction > 1)
        throw new RangeError('分屏须在 0–1 之间。');
      view.setLightingSplit(fraction);
      return view.lightingState();
    },
    setLightingCascade(index) {
      if (!Number.isInteger(index) || index < -1 || index > 4)
        throw new RangeError('级联索引须为 -1 或 0–4。');
      view.setLightingCascade(index);
      return view.lightingState();
    },
    stepTicks,
    verifyAllPuzzles,
  };
  Object.defineProperty(window, '__DEBUG_METRICS__', {
    configurable: true,
    get: (): DebugMetrics => {
      const gpu = view.getGpuMetrics();
      return {
        gpu,
        graphics: view.getRendererInfo(),
        gpuTimingSupported: gpu?.gpuTimingSupported ?? false,
        jfaSdfMs: gpu?.jfaSdfMs ?? null,
        rcTraceMs: gpu?.rcTraceMs ?? null,
        rcMergeMs: gpu?.rcMergeMs ?? null,
        rcResolveMs: gpu?.rcResolveMs ?? null,
        bloomCompositeMs: gpu?.bloomCompositeMs ?? null,
        gpuTotalMs: gpu?.gpuTotalMs ?? null,
        cpuSubmitMs: gpu?.cpuSubmitMs ?? null,
        fps: session.metrics.fps,
        performance: performanceRuntime.snapshot(),
        sleepingChunkRatio: session.sim.chunks.sleepingChunkRatio,
        simMs: session.metrics.stepMs,
        thermalMs: session.metrics.thermalMs,
        thermalBackend: thermalStatus(session.sim.world),
        airflowMs: session.metrics.airflowMs,
        renderMs: session.metrics.renderMs,
        lighting: view.lightingState(),
        multiBounceGI: view.getMultiBounceGI(),
        timeScale: session.timeScale,
        probes: view.probes.snapshot(),
        laboratory: lab.snapshot(),
        optical: view.getOpticalMetrics(),
        atmosphere: atmosphereMetrics(session.sim),
        physicsFields: {
          thermalUpdatedCells: session.sim.thermal.updatedCells,
          airflowGridWidth: session.sim.airflow.width,
          airflowGridHeight: session.sim.airflow.height,
        },
        worldWidth: session.sim.world.width,
        worldHeight: session.sim.world.height,
        activeChunks: session.sim.dirty.curr.count,
        activeParticles: session.sim.particles.count,
        activeEnemies: session.isDungeon() ? session.dungeon.enemies.targets.length : 0,
        mode: session.mode,
        depth: session.isDungeon() ? session.dungeon.run.floor : null,
        biomeId: session.isDungeon() ? session.dungeon.run.biomeId : null,
        activeMutators: session.isDungeon() ? session.dungeon.run.mutatorIds : noMutators,
        playerHp: session.isWizard() ? session.wizard.player.hp : null,
        puzzleState: session.isPuzzle()
          ? {
              level: session.puzzle.level.id,
              status: session.puzzle.status,
              ticks: session.puzzle.elapsed,
            }
          : null,
        activeAudioNodes: audio.sound.activeAudioNodes,
        audio: audio.reportAudio(),
      };
    },
  });
}
