import { emitDiscovery } from '../progression/DiscoverySignals';
import type { SimulationEngine } from '../core/SimulationEngine';
import { AIR, WATER, SPARK, ELECTRIC, conducts } from '../core/materials';
import type { SpellTarget } from './WandCatalog';

const valid = (sim: SimulationEngine, x: number, y: number) =>
  x >= 0 && y >= 0 && x < sim.world.width && y < sim.world.height;
export function conductiveArc(sim: SimulationEngine, x: number, y: number, limit: number,
  targets: readonly SpellTarget[], direct: SpellTarget | undefined, glow: (a: number, b: number) => void,
  hit: (z: SpellTarget) => void) {
  const world = sim.world.mat,
      queue: number[] = [],
      seen = new Set<number>(),
      water = new Set<number>(),
      struck = new Set<SpellTarget>();
    const enqueue = (a: number, b: number) => {
      if (!valid(sim, a, b)) return;
      const i = b * sim.world.width + a;
      if (seen.has(i) || !conducts(world[i])) return;
      seen.add(i);
      queue.push(i);
    };
    // Enter one connected circuit. A strike on a dielectric cannot seed the far side.
    enqueue(x, y);
    if (!queue.length && valid(sim,x,y) && world[y * sim.world.width + x] === AIR) {
      enqueue(x, y + 1);
      if (!queue.length) enqueue(x + 1, y);
      if (!queue.length) enqueue(x - 1, y);
      if (!queue.length) enqueue(x, y - 1);
    }
    for (let k = 0; k < queue.length && k < limit; k++) {
      const i = queue[k],
        a = i % sim.world.width,
        b = Math.floor(i / sim.world.width);
      const fresh = !(sim.world.flags[i] & ELECTRIC);
      sim.brush(a, b, 0, SPARK);
      if (fresh && world[i] === WATER && (sim.world.flags[i] & ELECTRIC)) water.add(i);
      if (k % 3 === 0) glow(a, b);
      for (const z of targets)
        if (
          z !== direct &&
          !z.dead &&
          (z.wet > 15 || z.wetConductor) &&
          !struck.has(z) &&
          a >= z.x - 1 &&
          a <= z.x + z.width &&
          b >= z.y - 1 &&
          b <= z.y + z.height
        ) {
          struck.add(z);
          hit(z);
        }
      enqueue(a + 1, b);
      enqueue(a - 1, b);
      enqueue(a, b + 1);
      enqueue(a, b - 1);
    }
    // Only directly adjacent wet cells count: several puddles bridged by metal are not one wet region.
    if (water.size >= 30 && connectedWet(water, sim.world.width)) emitDiscovery(sim.world, 'L06');
    if (!queue.length && valid(sim, x, y)) sim.brush(x, y, 0, SPARK);
}

function connectedWet(cells:Set<number>,width:number) {
  for (const root of cells) {
    const q=[root]; cells.delete(root);
    for(let j=0;j<q.length;j++) {
      const i=q[j],x=i%width, neighbors=[i-width,i+width];
      if(x>0) neighbors.push(i-1);
      if(x+1<width) neighbors.push(i+1);
      for(const k of neighbors) if(cells.delete(k)) q.push(k);
      if(q.length>=30) return true;
    }
  }
  return false;
}
