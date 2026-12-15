import { encodeSnapshot } from '../sim-core/SnapshotCodec';
import type { captureDungeonFrame } from './DungeonCheckpoint';
import { encodeKernelLane } from './DungeonKernelCompression';

const KERNEL = 0x5501, HOST = 0x5502, LANES = 0x5503;
export const sections = [KERNEL, HOST, LANES];
export const VERSION = 1;
export type DungeonFrame = ReturnType<typeof captureDungeonFrame>;

/** Shared by browser worker and foreground/headless saves. Both produce the same PHS3 envelope. */
export async function encodeDungeonFrame({ kernel, graph, width, height, tick }: DungeonFrame) {
  const bytes = await encodeKernelLane(await encodeSnapshot(kernel));
  return encodeSnapshot({ width, height, tick, inputSequence: 0, materialVersion: VERSION,
    sections: [{ id: KERNEL, bytes }, { id: HOST, bytes: graph.descriptor }, { id: LANES, bytes: graph.data }] });
}
