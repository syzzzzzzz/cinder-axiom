import { prepareFloor } from './PrepareFloor';
import { physicalBossDepth } from '../gameplay/DungeonBossHost';
import { canBuild, changeAtBench, nearbyStation, restoreRigRecipe,
  saveMountedRig, toolbox } from '../gameplay/DungeonRigging';
import { ownedParts } from '../gameplay/PartsInventory';
import { START_KNOWN, partClue, readPartsArchive } from '../gameplay/PartsCodex';
import { renderRelicBench } from '../ui/RelicBench';
import { RiggingBench } from '../ui/RiggingBench';
import { Onboarding } from '../ui/Onboarding';
import { RiggingDock } from '../ui/RiggingDock';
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
  const lab = () => session.dungeon;
  const onboarding = new Onboarding(session, actions, ui.get('stage'));
  let resumeBench = false;
  const riggingBench = new RiggingBench({
    canBuild: () => session.isDungeon() && canBuild(lab()),
    relics: mount => renderRelicBench(mount, lab(), actions.stopInput),
    equipped: frame => lab().wizard.wands.slots[frame]?.rig ?? {},
    parts: () => ownedParts(toolbox(lab())),
    change: (frame, slot, part) => {
      const before = lab().wizard.wands.slots[frame]?.rig;
      if (!changeAtBench(lab(), frame, slot, part)) return false;
      if (before) onboarding.fit(frame, before, lab().wizard.wands.slots[frame].rig!);
      return true;
    },
    onTrial: (frame, rig) => onboarding.trial(frame, rig),
    known: id => START_KNOWN.includes(id) || readPartsArchive().known.includes(id),
    clue: partClue,
    recipes: () => readPartsArchive().recipes,
    save: (frame, name) => saveMountedRig(lab(), frame, name),
    apply: (frame, name) => restoreRigRecipe(lab(), frame, name),
    aliquot: frame => lab().wizard.wands.slots[frame]?.aliquot ?? 0,
    onClose: () => {
      actions.stopInput();
      wizardHUD.sync();
      if (resumeBench && session.isDungeon() && session.paused && lab().run.state === 'playing') actions.toggle();
      resumeBench = false;
      session.overlayDirty = true;
    },
  });
  function openRigging() {
    if (!session.isDungeon() || session.pendingStarter || session.pausedByMenu || !canBuild(lab())) return false;
    if (riggingBench.visible) return true;
    actions.stopInput();
    const station = nearbyStation(lab());
    const wands = lab().wizard.wands;
    const relics = (station !== undefined || lab().run.state === 'rest') && !wands.slots[wands.selected]?.rig;
    if (station?.name === '安全炼金工坊') lab().run.workshopVisited = true;
    resumeBench = !session.paused;
    if (resumeBench) actions.toggle();
    riggingBench.open(wands.selected, false, relics);
    return true;
  }
  const rigging = new RiggingDock(ui.get('stage'), lab, openRigging, actions.stopInput);
  async function onward(abyss: boolean) {
    const d = session.dungeon, run = d.run;
    if (session.loading || (abyss ? run.state !== 'choice' : run.state !== 'rest' || run.selected < 0)) return;
    const plan = run.nextPlan();
    const macro = d.large && plan.depth !== 4 && (plan.depth === 3 || !physicalBossDepth(plan.depth));
    try {
      const prepared = macro ? await prepareFloor(session, plan) : undefined;
      if (macro && !prepared) return;
      if (!(abyss ? d.enterAbyss(prepared) : d.descend(prepared))) return;
      if (abyss) session.lore.ending('abyss');
      actions.enterDepth();
    } catch (error) {
      actions.enterMenu();
      throw error;
    }
  }
  const dungeonHUD = new DungeonHUD(
    session.dungeon,
    () => wizardHUD.sync(),
    () => onward(false),
    actions.beginRun,
    actions.enterPortal,
    actions.finishRun,
    () => onward(true),
    actions.jumpDepth,
    actions.stopInput,
    () => {
      wizardHUD.sync();
      if (session.paused) actions.toggle();
    },
    telemetry.pick,
    rigging, openRigging,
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
    stopInput: actions.stopInput,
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

  return { hub, dungeonHUD, rigging, riggingBench, openRigging, onboarding,
    wizardHUD, puzzleHUD, preset, hint, labRun, extra };
}
export type GameHud = ReturnType<typeof createGameHud>;
