import type { GameSession } from './GameSession';
import type { GameAudio } from './GameAudio';
import type { RuntimeActions } from './RuntimeActions';
import * as ui from '../ui/HUD';
import { WizardHUD } from '../ui/WizardHUD';
import { DungeonHUD } from '../ui/DungeonHUD';
import { PuzzleHUD } from '../puzzle/PuzzleHUD';
import { verifyAllPuzzles } from '../puzzle/PuzzleVerifier';
import { ModeHub } from '../ui/ModeHub';
import type { RunTelemetry } from './RunTelemetry';
/** Connects mode UI controls to commands without owning simulation or transition state. */
export function createGameHud(
  session: GameSession,
  audio: GameAudio,
  actions: Pick<
    RuntimeActions,
    | 'loadLab'
    | 'toggle'
    | 'enterDepth'
    | 'beginRun'
    | 'enterPortal'
    | 'finishRun'
    | 'jumpDepth'
    | 'loadPuzzle'
    | 'togglePuzzle'
    | 'resetPuzzle'
    | 'demoPuzzle'
    | 'startRoguelike'
    | 'loadPreset'
    | 'resumeGame'
    | 'restartMode'
    | 'enterMenu'
    | 'showPauseMenu'
    | 'toggleRunMutator'
    | 'stopInput'
  >,
  telemetry: RunTelemetry,
) {
  const preset = ui.get<HTMLSelectElement>('preset'),
    hint = ui.get('labHint');
  const labRun = ui.get<HTMLButtonElement>('runLab'),
    extra = ui.get<HTMLButtonElement>('extraLab');
  const wizardHUD = new WizardHUD(
    session.wizard,
    () => {
      actions.loadLab();
      if (session.paused) actions.toggle();
    },
    () => {
      if (session.paused) actions.toggle();
    },
  );
  const dungeonHUD = new DungeonHUD(
    session.dungeon,
    () => wizardHUD.sync(),
    () => {
      if (!session.dungeon.descend()) return;
      actions.enterDepth();
    },
    actions.beginRun,
    actions.enterPortal,
    actions.finishRun,
    () => {
      if (session.dungeon.enterAbyss()) {
        session.lore.ending('abyss');
        actions.enterDepth();
      }
    },
    actions.jumpDepth,
    actions.stopInput,
    () => {
      wizardHUD.sync();
      if (session.paused) actions.toggle();
    },
    telemetry.pick,
  );
  wizardHUD.visible(false);
  wizardHUD.setRun(null);
  dungeonHUD.visible(false);
  const puzzleHUD = new PuzzleHUD(
    session.puzzle,
    actions.loadPuzzle,
    actions.togglePuzzle,
    actions.resetPuzzle,
    actions.demoPuzzle,
    verifyAllPuzzles,
  );
  puzzleHUD.visible(false);
  function randomSeed() {
    const buf = new Uint32Array(2);
    crypto.getRandomValues(buf);
    return Array.from(buf, (n) => n.toString(36))
      .join('-')
      .toUpperCase();
  }
  const hub = new ModeHub({
    startRoguelike: actions.startRoguelike,
    loadPuzzle: actions.loadPuzzle,
    loadPreset: actions.loadPreset,
    resume: actions.resumeGame,
    restart: actions.restartMode,
    home: actions.enterMenu,
    pause: actions.showPauseMenu,
    volume: (v) => audio.sound.mixer.setMasterVolume(v),
    toggleMutator: actions.toggleRunMutator,
    drawer: () => {
      actions.stopInput();
      session.overlayDirty = true;
    },
    freshRun: () => actions.startRoguelike(randomSeed(), session.runOptions),
  });

  return { hub, dungeonHUD, wizardHUD, puzzleHUD, preset, hint, labRun, extra };
}
export type GameHud = ReturnType<typeof createGameHud>;
