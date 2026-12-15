import type { GameSession } from './GameSession';
import type { GameHud } from './GameHud';
import type { SceneView } from './SceneView';
import type { GameAudio } from './GameAudio';
import type { FrameClock } from './FrameClock';
import type { SceneEvents } from './SceneEvents';
import type { RuntimeActions } from './RuntimeActions';
import type { GameMode, PublicState } from './GameTypes';
import { W, H } from '../core/materials';
import * as ui from '../ui/HUD';
import { seedMenuScene } from '../ui/MenuScene';
import { readRunRecords } from '../gameplay/RoguelikeRun';
import { gameState } from './RuntimeSnapshot';
declare const __QA_RECORDER__: boolean;

/** Releases the previous mode before binding the next world. Scene replacement resets clock, pools, audio and camera. */
export function createModeRouter(
  session: GameSession,
  hud: GameHud,
  view: SceneView,
  audio: GameAudio,
  clock: FrameClock,
  events: SceneEvents,
  actions: Pick<
    RuntimeActions,
    'stopInput' | 'togglePuzzle' | 'leavePuzzle' | 'loadPuzzle' | 'loadPreset' | 'startRoguelike'
  >,
  beforeTransition = () => {},
) {
  const ROGUE_W = 426,
    ROGUE_H = 240;
  function fitViewport() {
    const rogue = session.isDungeon();
    const portrait = rogue && innerHeight > innerWidth &&
      (document.body.classList.contains('touch-enabled') || matchMedia('(pointer: coarse)').matches);
    // Preserve square world pixels: enlarge the logical vertical view rather than stretching sprites.
    const h = portrait ? Math.max(320, Math.min(540, Math.round(ROGUE_W * (innerHeight - 270) / innerWidth))) :
      rogue ? ROGUE_H : H;
    view.resizeViewport(rogue ? ROGUE_W : W, h);
  }
  window.addEventListener('resize', fitViewport);
  new MutationObserver(fitViewport).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  function showWorldState() {
    ui.showPause(session.paused);
    if (session.isPuzzle()) ui.state.textContent = '谜题 · 480 × 270 · 固定视口';
    if (session.isDungeon())
      ui.state.textContent =
        (session.paused ? '已暂停' : '运行中') +
        ' · 世界 ' +
        session.sim.world.width +
        ' × ' +
        session.sim.world.height +
        ' · 视口 ' +
        session.viewport.width +
        ' × ' +
        session.viewport.height;
    if (session.isMenu()) ui.state.textContent = '模式大厅 · 实时炼金背景';
  }
  function toggle() {
    if (session.pausedByMenu || session.pendingStarter) return;
    if (session.isPuzzle()) {
      actions.togglePuzzle();
      return;
    }
    if (session.paused && session.isDungeon() && session.dungeon.run.state !== 'playing') return;
    session.paused = !session.paused;
    clock.reset();
    showWorldState();
  }
  function updateRecords() {
    const r = readRunRecords();
    hud.hub.setRecords(r.bestAbyssDepth, r.cleanWins);
  }
  function transition(next: GameMode) {
    session.loading = false;
    beforeTransition();
    hud.onboarding.stop();
    actions.stopInput();
    actions.leavePuzzle();
    if (session.isDungeon()) session.dungeon.release();
    session.wizard.reset();
    hud.wizardHUD.visible(false);
    hud.wizardHUD.setRun(null);
    hud.dungeonHUD.visible(false);
    audio.reset();
    session.training = false;
    session.showcaseId = 0;
    session.mode = next;
    if (next !== 'SANDBOX') session.setTimeScale(1);
    session.requestedIgnition = false;
    session.demo.cursor = 0;
    session.demo.steps = [];
    session.scriptedCast = null;
    session.pausedByMenu = session.resumeOnClose = false;
    clock.reset();
    session.paused = true;
    session.metrics.stepMs = session.metrics.renderMs = 0;
    session.metrics.thermalMs = session.metrics.airflowMs = 0;
    session.metrics.ticks = 0;
    session.deathShown = false;
    hud.hub.setDeath(null);
    view.setZoom(1);
    hud.hub.setPaused(false);
    hud.hub.setDrawer(false);
    hud.hub.setSandboxed(false);
    hud.hub.setMode(next);
    updateRecords();
    session.menuCamera.x = session.menuCamera.y = 0;
    fitViewport();
  }
  function enterMenu(): PublicState {
    transition('MENU');
    session.sim.resize(W, H);
    seedMenuScene(session.sim);
    session.paused = false;
    view.ambient.disabled = false;
    view.ambient.value = '34';
    view.lightingUI();
    ui.canvas.setAttribute('aria-label', '炼金大厅实时背景');
    view.invalidateScene();
    showWorldState();
    events.clearTotals();
    return gameState(session);
  }
  function showPauseMenu() {
    if (
      session.pausedByMenu ||
      session.deathShown ||
      (session.isDungeon() && session.dungeon.run.state === 'dead')
    )
      return;
    actions.stopInput();
    if (__QA_RECORDER__ && !session.paused && !session.isMenu()) {
      window.dispatchEvent(new Event('cinder:qa-before-pause'));
    }
    session.resumeOnClose = !session.paused;
    if (session.isPuzzle() && session.resumeOnClose) session.puzzle.pause();
    session.pausedByMenu = true;
    session.paused = true;
    clock.reset();
    showWorldState();
    hud.hub.setPaused(true);
  }
  function resumeGame() {
    if (!session.pausedByMenu) return;
    actions.stopInput();
    session.pausedByMenu = false;
    session.paused = !session.resumeOnClose;
    clock.reset();
    if (session.isPuzzle() && session.resumeOnClose) session.puzzle.start();
    hud.hub.setPaused(false);
    showWorldState();
    audio.updateScore(performance.now(), true);
  }
  function restartMode() {
    if (session.isDungeon()) return actions.startRoguelike(session.lastSeed, session.runOptions);
    if (session.isPuzzle()) return actions.loadPuzzle(session.lastPuzzle);
    if (session.isMenu()) return enterMenu();
    return actions.loadPreset(session.sandboxPreset);
  }
  function toggleDebugBar(show?: boolean) {
    session.debugBar = typeof show === 'boolean' ? show : !session.debugBar;
    hud.hub.setDebug(session.debugBar);
    if (!session.debugBar) {
      if (session.isDungeon()) session.setTimeScale(1);
      ui.debug.checked = false;
      session.overlayDirty = true;
    }
    return session.debugBar;
  }
  function setMode(request: string) {
    switch (request.toUpperCase()) {
      case 'MENU':
        return enterMenu();
      case 'ROGUELIKE':
        return actions.startRoguelike(session.lastSeed);
      case 'PUZZLE':
      case 'PUZZLES':
        return actions.loadPuzzle(session.lastPuzzle);
      case 'SANDBOX':
        return actions.loadPreset(session.sandboxPreset);
      default:
        throw new RangeError('未知游戏模式：' + request);
    }
  }

  return {
    transition,
    toggle,
    showWorldState,
    enterMenu,
    showPauseMenu,
    resumeGame,
    restartMode,
    toggleDebugBar,
    setMode,
  };
}
export type ModeRouter = ReturnType<typeof createModeRouter>;
