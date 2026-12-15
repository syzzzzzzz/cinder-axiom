import type { GameMode, PublicState, StartRunOptions } from './GameTypes';
/** Narrow command ports connect browser callbacks to mode controllers without owning the session. */
export interface RuntimeActions {
  toggle(): void;
  stopInput(): void;
  enterDepth(): void;
  beginRun(seed: string, repeat?: boolean): void;
  enterPortal(): void;
  finishRun(): void;
  jumpDepth(depth: number, biomeId?: string, ids?: string[], fixture?: import('../gameplay/Landmarks').LandmarkId):
    PublicState;
  loadPuzzle(index: number): PublicState;
  togglePuzzle(): void;
  resetPuzzle(): void;
  demoPuzzle(): void;
  startRoguelike(seed?: string, options?: StartRunOptions): Promise<PublicState>;
  loadPreset(id: string | number): PublicState;
  resumeGame(): void;
  restartMode(): PublicState | Promise<PublicState>;
  enterMenu(): PublicState;
  showPauseMenu(): void;
  toggleRunMutator(id: string): void;
  toggleDebugBar(show?: boolean): boolean;
  tick(): void;
  transition(next: GameMode): void;
  showWorldState(): void;
  setMode(request: string): PublicState | Promise<PublicState>;
  leavePuzzle(): void;
  loadLab(): void;
  tryIgnition(): void;
}
