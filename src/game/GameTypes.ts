export type GameMode = 'MENU' | 'ROGUELIKE' | 'PUZZLE' | 'SANDBOX';
export type StarterKitId =
  import('../gameplay/StarterKits').BasicKitId | import('../progression/Archetypes').ArchetypeChoice;
export type StartRunOptions = {
  starterKit?: StarterKitId;
  daily?: boolean;
  heat?: import('../gameplay/Mutators').MutatorId;
  unlockAllForLab?: boolean;
  starterPayload?: string;
  chooseKit?: boolean;
  recordPlaytest?: boolean;
  direct?: boolean;
  abyss?: boolean;
  large?: boolean;
  biomeId?: string;
  mutatorIds?: readonly string[];
};
export type PublicState = {
  loading: boolean;
  mode: GameMode;
  viewport: { x: number; y: number; width: number; height: number };
  worldWidth: number;
  worldHeight: number;
  [name: string]: unknown;
};
