import { CoarsePoisson } from './CoarsePoisson';
import type { FieldBounds } from './MagneticFieldEddy';

const workspaces = new WeakMap<CoarsePoisson, CoarsePoisson>();

/** Solve the exact same Dirichlet problem on the live crop instead of sweeping millions of fixed cells. */
export function solveBoundedMagnetic(f: CoarsePoisson, box: FieldBounds, sweeps: number, omega: number) {
  // Coarse stencil starts two cells in. Round outer left/top down to preserve red-black parity.
  const l = ((box.left >> 2) + 1) & ~1, t = ((box.top >> 2) + 1) & ~1;
  const r = Math.min(f.nx, (box.right >> 2) + 3), b = Math.min(f.ny, (box.bottom >> 2) + 3);
  const nx = r - l, ny = b - t;
  let local = workspaces.get(f);
  if (!local || local.nx !== nx || local.ny !== ny) {
    local = new CoarsePoisson(nx, ny);
    workspaces.set(f, local);
  }
  const lanes = ['potential', 'status', 'kx', 'ky', 'rhs'] as const;
  for (const key of lanes) {
    const lane = local[key], source = f[key];
    for (let y = 0; y < ny; y++) {
      const from = (t + y) * f.nx + l;
      lane.set(source.subarray(from, from + nx), y * nx);
    }
  }
  local.solve(sweeps, omega);
  f.sweeps = local.sweeps;
  for (let y = 0; y < ny; y++) {
    f.potential.set(local.potential.subarray(y * nx, (y + 1) * nx), (t + y) * f.nx + l);
  }
}
