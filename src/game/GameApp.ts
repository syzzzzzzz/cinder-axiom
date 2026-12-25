import { observeQaErrors } from '../qa/QaCapture';
import { bindContinueMenu } from './ContinueMenu';
import { createDungeonAutosave } from './DungeonAutosave';
import { startThermalTrial } from './BrowserThermal';
import { GameSession } from './GameSession';
import { createGameAudio } from './GameAudio';
import { createSceneEvents } from './SceneEvents';
import { createSceneView } from './SceneView';
import { createGameHud } from './GameHud';
import { createInputController } from './InputController';
import { createLoopScheduler } from './LoopScheduler';
import { FrameClock } from './FrameClock';
import { createModeRouter } from './ModeRouter';
import { createRunMode } from './RunMode';
import { createSandboxMode } from './SandboxMode';
import { createPuzzleMode } from './PuzzleMode';
import { createGameStep } from './GameStep';
import { installDebugBridge } from './DebugBridge';
import { installHardwareBenchmark } from '../ui/HardwareBenchmark';
import { createLabRuntime } from './LabRuntime';
import { createRunTelemetry } from './RunTelemetry';
import { createPerformanceRuntime } from './PerformanceRuntime';
import { createBootCalibration } from './BootCalibration';
import { CompendiumModal } from '../ui/CompendiumModal';
import type { RuntimeActions } from './RuntimeActions';
export type { GameMode, StartRunOptions } from './GameTypes';
/** Browser composition root. Controllers register callbacks here, then the mode router opens the live menu. */
declare const __QA_RECORDER__: boolean;
export class GameApp {
  constructor() {
    const readQaErrors = __QA_RECORDER__ ? observeQaErrors() : null;
    const session = new GameSession();
    const clock = new FrameClock(), saves = createDungeonAutosave(session);
    const events = createSceneEvents(() => session.sim);
    const audio = createGameAudio(session);
    const stage = document.getElementById('stage');
    if (stage) session.lore.mount(stage);
    new CompendiumModal(session.compendium, () => audio.sound.discoveryPluck(), session.lore.archive);
    const view = createSceneView(session);
    const performance = createPerformanceRuntime(session,view);
    const telemetry = createRunTelemetry(session);
    const actions: RuntimeActions = {
      transition: (next) => router.transition(next),
      toggle: () => { if (!session.qaOpen) router.toggle(); },
      showWorldState: () => router.showWorldState(),
      enterMenu: () => router.enterMenu(),
      showPauseMenu: () => {
        if (session.qaOpen || session.pausedByMenu) return;
        router.showPauseMenu();
        if (session.pausedByMenu) saves.request();
      },
      resumeGame: () => router.resumeGame(),
      restartMode: () => router.restartMode(),
      toggleDebugBar: (show) => router.toggleDebugBar(show),
      setMode: (request) => router.setMode(request),
      togglePuzzle: () => puzzles.togglePuzzle(),
      resetPuzzle: () => puzzles.resetPuzzle(),
      demoPuzzle: () => puzzles.demoPuzzle(),
      loadPuzzle: (index) => puzzles.loadPuzzle(index),
      leavePuzzle: () => puzzles.leavePuzzle(),
      enterDepth: () => run.enterDepth(),
      beginRun: (seed, repeat) => run.beginRun(seed, repeat),
      enterPortal: () => run.enterPortal(),
      finishRun: () => run.finishRun(),
      jumpDepth: (depth, biomeId, mutators, fixture) => run.jumpDepth(depth, biomeId, mutators, false, fixture),
      startRoguelike: (seed, options) => run.startRoguelike(seed, options),
      toggleRunMutator: (id) => run.toggleRunMutator(id),
      loadLab: () => sandbox.loadLab(),
      loadPreset: (id) => sandbox.loadPreset(id),
      tryIgnition: () => sandbox.tryIgnition(),
      stopInput: () => input.stopInput(),
      tick: () => scheduler.sampleTick(),
    };
    const hud = createGameHud(session, audio, actions, telemetry);
    const router = createModeRouter(session, hud, view, audio, clock, events, actions, () => {
      lab.leave();
      run.closeStarter();
      telemetry.leave();
      session.lore.leave();
    });
    const puzzles = createPuzzleMode(session, hud, view, events, clock, actions);
    const run = createRunMode(session, hud, view, audio, events, actions, telemetry);
    bindContinueMenu(run.resumeSaved, () => session.isMenu());
    const sandbox = createSandboxMode(session, hud, view, audio, events, actions);
    const lab = createLabRuntime(session, view, sandbox);
    view.bindLabSync(() => lab.sync());
    view.probes.setContextProvider(() => {
      const entry = lab.snapshot();
      return entry.active && entry.preset !== null
        ? { preset: entry.preset, seed: entry.seed, factors: entry.factors }
        : { preset: session.sandboxPreset };
    });
    lab.onConditionsChange=()=>view.probes.refreshContext();
    const input = createInputController(session, hud, audio, actions, view.cycleScienceView,
      view.resizeViewport, view.captureProbe);
    const simulate = createGameStep(session, hud, audio, events, clock, actions);
    const scheduler = createLoopScheduler(session, hud, view, audio, events, clock, {
      ...actions,
      tick: () => { simulate(); saves.tick(); },
    }, telemetry, performance, input.frame);
    const boot=createBootCalibration(session,view,performance,actions.stopInput);
    installDebugBridge(session, hud, view, audio, actions, lab, run.chooseStarter, run.jumpToBoss, performance, boot);
    installHardwareBenchmark((active) => {
      session.benchmarkActive = active;
      if (active) actions.stopInput();
      else view.invalidateDisplay();
    }, telemetry.benchmark, () => !session.benchmarkActive);
    router.toggleDebugBar(false);
    router.enterMenu();
    if (readQaErrors) {
      void import('../qa/QaRecorder').then(qa => qa.mountQaRecorder(session, actions.stopInput, readQaErrors));
    }
    scheduler.start();
    startThermalTrial(); // Benchmark UI stays opt-in; thermal backend detection is non-modal.
  }
}
