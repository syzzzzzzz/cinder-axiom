import { finishAtelier } from './Atelier';
import { puzzleBackdrop } from './Blueprint';
import { LEVELS_12 } from './Levels12';
import { LEVELS_34 } from './Levels34';
import { LEVELS_56 } from './Levels56';
import { LEVELS_78 } from './Levels78';
import type { PuzzleLevel } from './PuzzleTypes';

export const PUZZLE_LEVELS: readonly PuzzleLevel[] = [
  ...LEVELS_12,
  ...LEVELS_34,
  ...LEVELS_56,
  ...LEVELS_78,
].map((level) => ({
  ...level,
  build(world) {
    puzzleBackdrop(world, level.id);
    const setup = level.build(world);
    finishAtelier(world, level.id, setup);
    return {
      ...setup,
      lights: [
        { x: 30, y: 105, r: 172, g: 111, b: 61, radius: 48 },
        { x: 453, y: 105, r: 105, g: 133, b: 176, radius: 47 },
        { x: 238, y: 22, r: 73, g: 112, b: 144 },
        ...(setup.lights ?? []),
      ],
    };
  },
}));
