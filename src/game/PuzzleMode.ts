import type { GameSession } from './GameSession';
import type { GameHud } from './GameHud';
import type { SceneView } from './SceneView';
import type { SceneEvents } from './SceneEvents';
import type { FrameClock } from './FrameClock';
import type { RuntimeActions } from './RuntimeActions';
import { PUZZLE_LEVELS } from '../puzzle/PuzzleLevels';
import * as ui from '../ui/HUD';
import { gameState } from './RuntimeSnapshot';
/** Owns puzzle entry, planning and deterministic reference-solution replay. */
export function createPuzzleMode(
  session: GameSession,
  hud: GameHud,
  view: SceneView,
  events: SceneEvents,
  clock: FrameClock,
  actions: Pick<RuntimeActions, 'transition' | 'showWorldState'>,
) {
  const PUZZLE_IDS = new Set(PUZZLE_LEVELS.map((l) => l.id));
  function leavePuzzle() {
    if (!session.isPuzzle()) return;
    session.demo.active = false;
    session.puzzle.release();
    hud.puzzleHUD.visible(false);
    session.brush.pointer = -1;
  }
  function syncPuzzlePause() {
    session.paused = session.puzzle.status !== 'running';
    clock.reset();
    actions.showWorldState();
  }
  function togglePuzzle() {
    if (session.puzzle.status === 'running') session.puzzle.pause();
    else if (session.puzzle.status === 'planning') session.puzzle.start();
    syncPuzzlePause();
    hud.puzzleHUD.update(session.demo.active);
  }
  function resetPuzzle() {
    session.demo.active = false;
    session.demo.cursor = 0;
    session.brush.pointer = -1;
    session.puzzle.reset();
    syncPuzzlePause();
    view.invalidateScene();
    actions.showWorldState();
    hud.puzzleHUD.resetView();
  }
  function demoPuzzle() {
    resetPuzzle();
    session.demo.active = true;
    session.demo.steps = [...session.puzzle.level.solutionSteps].sort((a, b) => a.tick - b.tick);
    session.puzzle.start();
    syncPuzzlePause();
    hud.puzzleHUD.update(true);
  }
  function loadPuzzle(index: number) {
    if (!PUZZLE_IDS.has(index)) throw new RangeError('请选择第 1–8 关。');
    actions.transition('PUZZLE');
    session.lastPuzzle = index;
    hud.dungeonHUD.visible(false);
    hud.wizardHUD.visible(false);
    hud.wizardHUD.setRun(null);
    hud.preset.value = '9';
    session.puzzle.load(index);
    session.brush.pointer = -1;
    session.demo.active = false;
    session.demo.cursor = 0;
    view.ambient.disabled = false;
    view.ambient.value = '39';
    view.lightingUI();
    ui.canvas.setAttribute('aria-label', '炼金谜题画布：放置限量材料');
    ui.get('controlHelp').textContent = '空格 启动／暂停 · R 重置 · F1 验证／参考演示';
    hud.hint.textContent = '选择一关，在暂停时放置材料，或边运行边补画。';
    hud.labRun.textContent = '重置谜题';
    hud.extra.hidden = true;
    syncPuzzlePause();
    view.invalidateScene();
    actions.showWorldState();
    hud.puzzleHUD.visible(true);
    hud.puzzleHUD.resetView();
    events.clearTotals();
    return gameState(session);
  }

  return { leavePuzzle, syncPuzzlePause, togglePuzzle, resetPuzzle, demoPuzzle, loadPuzzle };
}
export type PuzzleMode = ReturnType<typeof createPuzzleMode>;
