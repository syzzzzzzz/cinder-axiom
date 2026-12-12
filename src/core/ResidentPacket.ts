import type { GridWorld } from './GridWorld';

type Swap = (a: number, b: number) => boolean;
/** Handler lifetime follows the owning grid's exact material view, never its reusable dimensions. */
const resident = new WeakMap<Uint8Array, Swap>();
export function bindResidentPacket(world: GridWorld, swap: Swap) {
  const key = world.mat;
  resident.set(key, swap);
  return () => { if (resident.get(key) === swap) resident.delete(key); };
}
export function swapResidentPacket(world: GridWorld, a: number, b: number) {
  return resident.get(world.mat)?.(a, b) ?? false;
}
