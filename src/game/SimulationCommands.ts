import { MATERIAL_COUNT } from '../core/materials';
import type { SimulationEngine } from '../core/SimulationEngine';
import type { GameStructures } from './GameStructures';

const LIMIT = 4096, MAX_AREA = 4096;
export interface CommandInput {
  readonly tick: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly material: number;
}
export interface SimulationCommand extends CommandInput { readonly seq: number }
export interface CommandState {
  inputSequence?: number;
  pendingCommands?: SimulationCommand[];
}

function expect(ok: unknown, reason: string): asserts ok {
  if (!ok) throw new RangeError('Simulation command: ' + reason);
}

function validateInput(sim: SimulationEngine, input: CommandInput) {
  const { width: w, height: h } = sim.world;
  expect(input && Number.isSafeInteger(input.tick) && input.tick >= sim.ticks, 'past or invalid tick');
  expect(Number.isInteger(input.x) && Number.isInteger(input.y) && input.x >= 0 && input.y >= 0 &&
    Number.isInteger(input.width) && Number.isInteger(input.height) && input.width > 0 && input.height > 0 &&
    input.width * input.height <= MAX_AREA && input.x + input.width <= w && input.y + input.height <= h,
  'rectangle outside world or over budget');
  expect(Number.isInteger(input.material) && input.material >= 0 && input.material < MATERIAL_COUNT, 'material id');
}
export function validateCommands(sim: SimulationEngine, state: CommandState) {
  const q = state.pendingCommands, last = state.inputSequence ?? 0;
  expect(Number.isSafeInteger(last) && last >= 0, 'sequence');
  if (q === undefined) return;
  expect(Array.isArray(q) && q.length <= LIMIT, 'queue capacity');
  let tick = -1, seq = 0;
  const visited = new Set<number>();
  for (const input of q) {
    validateInput(sim, input);
    const n = input.seq;
    expect(Number.isSafeInteger(n) && n > 0 && n <= last && !visited.has(n) &&
      (input.tick > tick || input.tick === tick && n > seq), 'sequence order');
    visited.add(n);
    tick = input.tick; seq = n;
  }
}

/** Admission order is stable even if callers schedule commands at different ticks. */
export function queueSimulationCommand(sim: SimulationEngine, state: CommandState, input: CommandInput) {
  validateInput(sim, input);
  const q = state.pendingCommands ?? [], seq = (state.inputSequence ?? 0) + 1;
  expect(q.length < LIMIT && Number.isSafeInteger(seq), 'queue or sequence capacity');
  const command = {
    tick: input.tick, seq, x: input.x, y: input.y, width: input.width, height: input.height, material: input.material,
  };
  let i = q.length;
  while (i && q[i - 1].tick > command.tick) i--;
  q.splice(i, 0, command);
  state.pendingCommands = q;
  state.inputSequence = seq;
  return seq;
}

/** Boundary for a deterministic host: consume current-tick input, then physics and scene structural systems. */
export function stepSimulation(sim: SimulationEngine, scene: GameStructures, state: CommandState) {
  const q = state.pendingCommands;
  if (q) {
    let i = 0;
    for (; i < q.length && q[i].tick === sim.ticks; i++) {
      const { x, y, width, height, material } = q[i];
      for (let row = y; row < y + height; row++) for (let col = x; col < x + width; col++) {
        sim.world.set(col, row, material);
        sim.dirty.paint(col, row);
      }
    }
    if (i) q.splice(0, i);
  }
  sim.step();
  scene.step();
}
