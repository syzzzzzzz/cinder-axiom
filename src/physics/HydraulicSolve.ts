import { CoarsePoisson } from './CoarsePoisson';

const SWEEPS = 12;

export class HydraulicSolve {
  private readonly grid: CoarsePoisson;
  sweeps = 0;

  constructor(private readonly worldWidth: number, height: number) {
    this.grid = new CoarsePoisson(Math.ceil(worldWidth / 4), Math.ceil(height / 4));
  }

  get backend() { return this.grid.backend; }

  private tile(i: number) {
    const x = i % this.worldWidth, y = Math.floor(i / this.worldWidth);
    return (y >> 2) * this.grid.nx + (x >> 2);
  }

  /** A submerged fine-grid component supplies open faces, not the tile-average liquid fraction. */
  discharge(connected: Int32Array, members: Int32Array, count: number, root: number, end: number, head: number) {
    const startTile = this.tile(root), endTile = this.tile(end);
    // Both free surfaces can occupy the same cut cell. The fine BFS is the authority in that case.
    if (startTile === endTile) return head > 0;
    const p = this.grid, w = this.worldWidth;
    p.reset();
    for (let j = 0; j < count; j++) {
      const i = members[j], tile = this.tile(i), x = i % w;
      p.status[tile] = 1;
      p.potential[tile] = head;
      if ((x & 3) === 3 && x + 1 < w && connected[i + 1] === root) p.kx[tile]++;
      if ((Math.floor(i / w) & 3) === 3 && i + w < connected.length && connected[i + w] === root) {
        p.ky[tile]++;
      }
    }
    p.status[startTile] = p.status[endTile] = 2;
    p.potential[endTile] = 0;
    p.solve(SWEEPS);
    this.sweeps += p.sweeps;
    const x = endTile % p.nx, y = Math.floor(endTile / p.nx);
    let flux = 0;
    const v = p.potential;
    if (x > 0) flux += p.kx[endTile - 1] * v[endTile - 1];
    if (x + 1 < p.nx) flux += p.kx[endTile] * v[endTile + 1];
    if (y > 0) flux += p.ky[endTile - p.nx] * v[endTile - p.nx];
    if (y + 1 < p.ny) flux += p.ky[endTile] * v[endTile + p.nx];
    return flux > 0;
  }
}
