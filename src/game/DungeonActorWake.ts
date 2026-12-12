import type { GridWorld } from '../core/GridWorld';

type Actor = { x: number; y: number; width: number; height: number };
/** Actor occupancy is deterministic host input. Save the remembered cell to avoid a spurious
 * wake on the first post-load tick, or retaining old enemies as dungeon floors change. */
export class DungeonActorWake {
  private world?: GridWorld;
  readonly positions = new Map<Actor, number>();
  private readonly seen = new Set<Actor>();
  begin(w: GridWorld) {
    if (w !== this.world) { this.world = w; this.positions.clear(); }
    this.seen.clear();
  }
  restore(w: GridWorld, saved: Map<Actor, number>) {
    this.begin(w);
    this.positions.clear();
    for (const [actor, pos] of saved) this.positions.set(actor, pos);
  }
  enter(p: Actor, grid: GridWorld['chunks']) {
    if (!grid) return;
    this.seen.add(p);
    const cell = ((p.x + p.width / 2) >> 6) + ((p.y + p.height / 2) >> 6) * grid.cols;
    if (this.positions.get(p) === cell) return;
    this.positions.set(p, cell);
    grid.wakeFootprint(Math.floor(p.x) - 1, Math.floor(p.y) - 1,
      Math.ceil(p.x + p.width), Math.ceil(p.y + p.height));
  }
  end() {
    for (const p of this.positions.keys()) if (!this.seen.has(p)) this.positions.delete(p);
  }
}
