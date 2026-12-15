import type { SimulationEngine } from '../core/SimulationEngine';
import {
  AIR,
  STONE,
  WOOD,
  SAND,
  WATER,
  OIL,
  ACID,
  LAVA,
  GUNPOWDER,
  METAL,
  ICE,
  CRYSTAL,
  CRYO_GEL,
  THERMITE,
  STICKY_TAR,
  ETHER,
  MUD,
  PRISM_CRYSTAL,
  FIRE,
  SPARK,
} from '../core/materials';
import type { DungeonLab } from '../gameplay/DungeonLab';
import { labBrushes } from '../ui/LabBrushes';
const brushes = {
  ...labBrushes,
  AIR,
  STONE,
  WOOD,
  SAND,
  WATER,
  OIL,
  ACID,
  LAVA,
  GUNPOWDER,
  METAL,
  ICE,
  CRYSTAL,
  CRYO_GEL,
  THERMITE,
  STICKY_TAR,
  ETHER,
  MUD,
  PRISM_CRYSTAL,
  FIRE,
  SPARK,
};
const ids = new Set<number>(Object.values(brushes));
/** Pixel coordinates in the world, not in the viewport. Clip before rasterizing so even huge off-map drags are bounded. */
export function paintWorldLine(
  sim: SimulationEngine,
  mat: string | number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  radius: number,
): boolean {
  const m =
    typeof mat === 'number' ? mat : brushes[String(mat).toUpperCase() as keyof typeof brushes];
  if (!ids.has(m) || ![x1, y1, x2, y2, radius].every(Number.isFinite) || radius < 0) return false;
  const r = Math.min(32, Math.floor(radius)),
    W = sim.world.width,
    H = sim.world.height,
    dx = x2 - x1,
    dy = y2 - y1;
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return false;
  let lo = 0,
    hi = 1;
  for (const [p, q] of [
    [-dx, x1 + r],
    [dx, W - 1 + r - x1],
    [-dy, y1 + r],
    [dy, H - 1 + r - y1],
  ]) {
    if (!p) {
      if (q < 0) return false;
      continue;
    }
    const t = q / p;
    if (p < 0) lo = Math.max(lo, t);
    else hi = Math.min(hi, t);
    if (lo > hi) return false;
  }
  const clamp = (x: number, n: number) => Math.max(-r, Math.min(n - 1 + r, Math.round(x)));
  let x = clamp(x1 + lo * dx, W),
    y = clamp(y1 + lo * dy, H);
  const bx = clamp(x1 + hi * dx, W),
    by = clamp(y1 + hi * dy, H),
    a = Math.abs(bx - x),
    b = -Math.abs(by - y),
    sx = x < bx ? 1 : -1,
    sy = y < by ? 1 : -1;
  let e = a + b,
    changed = false;
  for (;;) {
    if (sim.brush(x, y, r, m)) changed = true;
    if (x === bx && y === by) break;
    const d = 2 * e;
    if (d >= b) {
      e += b;
      x += sx;
    }
    if (d <= a) {
      e += a;
      y += sy;
    }
  }
  return changed;
}
export class SandboxTools {
  constructor(private readonly lab: DungeonLab) {}
  paintLine(mat: string | number, x1: number, y1: number, x2: number, y2: number, radius: number) {
    if (
      this.lab.run.campaign?.daily || this.lab.run.state !== 'playing' ||
      !paintWorldLine(this.lab.sim, mat, x1, y1, x2, y2, radius)
    )
      return false;
    this.lab.run.isSandboxed = true;
    return true;
  }
  spawnEnemy(kind: string, x: number, y: number, elite = false) {
    if (
      this.lab.run.campaign?.daily || this.lab.run.state !== 'playing' ||
      !this.lab.enemies.spawnOne(this.lab.sim, kind, x, y, elite)
    )
      return false;
    this.lab.run.isSandboxed = true;
    return true;
  }
  toggleMutator(id: string) {
    return !this.lab.run.campaign?.daily && this.lab.sandboxToggleMutator(id);
  }
}
