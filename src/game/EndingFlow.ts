import { archiveEnding, endingArchive, finalChapter } from '../gameplay/Endings';
import type { DungeonLab } from '../gameplay/DungeonLab';
import { local } from '../lore/ClueChainRegistry';
import { showEnding } from '../ui/EndingSequenceModal';
import { dungeonSaveStore } from './DungeonSaveStore';

export function bindAbyssShortcut(start: () => void) {
  const button = document.createElement('button');
  button.type = 'button';
  button.id = 'abyssUnlocked';
  button.textContent = local('火种通道 · 直下第 5 层', 'Ember route · Depth 5');
  document.querySelector('#hubRun .hub-action')?.append(button);
  const update = () => { button.hidden = !endingArchive().abyss; };
  button.onclick = () => {
    document.querySelector<HTMLDialogElement>('#hubUtilityPanel')?.close();
    start();
  };
  document.addEventListener('cinder:ending', update);
  update();
}

// Retain the D4 checkpoint while reading the epilogue. Only a committed player action consumes the slot.
export function playEnding(d: DungeonLab, again: () => void, home: () => void, descend: () => void) {
  const id = finalChapter(d);
  if (!id || !d.finishStandard()) return false;
  showEnding(d, id, action => {
    if (!d.run.debugAssisted && !d.run.isSandboxed) void dungeonSaveStore.clear();
    if (action === 'continue') {
      d.run.state = 'choice';
      descend();
    } else if (action === 'again') again();
    else home();
  });
  archiveEnding(id, d.run);
  return true;
}
