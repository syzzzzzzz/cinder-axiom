import type { GridWorld } from '../core/GridWorld';
import { discoveriesBound, emitDiscovery } from './DiscoverySignals';
type Counter = { tick: number; head: number; size: number; times: Int32Array };
const counters = new WeakMap<GridWorld, Counter>();
export function resetOil(w: GridWorld) { counters.delete(w); }
export function oilClock(w: GridWorld, tick: number) {
  if (!discoveriesBound(w)) return;
  const c = counters.get(w);
  if (c) c.tick = tick;
  else counters.set(w,{tick,head:0,size:0,times:new Int32Array(80)});
}
export function recordOil(w: GridWorld) {
  const c = counters.get(w);
  if (!c) return;
  c.times[c.head] = c.tick;
  c.head = (c.head+1)%80;
  c.size = Math.min(80,c.size+1);
  if (c.size===80 && c.tick-c.times[c.head]<120) emitDiscovery(w,'F08');
}
