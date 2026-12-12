import { stepProfiles } from '../core/StepProfile';
import { pressureCoefficient } from './StencilKernel';
import type { AirflowGrid } from './AirflowGrid';

export interface ActiveWind {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

const clampSpeed = (v: number) => Math.max(-12, Math.min(12, v));

/** Trace the upstream characteristic in grid-cell units, clamping at the first crossed solid face. */
function advect(g: AirflowGrid, b: ActiveWind, dissipating:boolean) {
  const { width: w, vx, vy, vxNext: nx, vyNext: ny, solidMask: wall } = g;
  for (let y = b.y0; y <= b.y1; y++) {
    for (let x = b.x0, i = y * w + x; x <= b.x1; x++, i++) {
      if (wall[i]) {
        nx[i] = ny[i] = 0;
        continue;
      }
      const dx = (vx[i] + vx[i - 1]) * -0.125,
        dy = (vy[i] + vy[i - w]) * -0.125;
      if (Math.abs(dx) + Math.abs(dy) < 0.004) {
        nx[i] = 0.97 * vx[i];
        ny[i] = 0.97 * vy[i];
        continue;
      }
      const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))));
      let px = x,
        py = y;
      for (let k = 1; k <= steps; k++) {
        const tx = Math.max(0, Math.min(w - 1.001, x + (dx * k) / steps));
        const ty = Math.max(0, Math.min(g.height - 1.001, y + (dy * k) / steps));
        const a = Math.round(tx),
          c = Math.round(ty);
        if (wall[c * w + a] || wall[Math.round(py) * w + a] || wall[c * w + Math.round(px)]) break;
        px = tx;
        py = ty;
      }
      const x0 = px | 0,
        y0 = py | 0,
        k = y0 * w + x0,
        fx = px - x0,
        fy = py - y0;
      const a = (1 - fx) * (1 - fy),
        c = fx * (1 - fy),
        d = (1 - fx) * fy;
      const e = fx * fy;
      nx[i] = 0.97 * (a * vx[k] + c * vx[k + 1] + d * vx[k + w] + e * vx[k + w + 1]);
      ny[i] = 0.97 * (a * vy[k] + c * vy[k + 1] + d * vy[k + w] + e * vy[k + w + 1]);
    }
  }
  for (let y = b.y0; y <= b.y1; y++) {
    const start = y * w + b.x0,
      end = y * w + b.x1;
    for (let i = start; i <= end; i++) {
      g.curl[i] = wall[i] ? 0 : (ny[i + 1] - ny[i - 1] - nx[i + w] + nx[i - w]) * 0.5;
    }
  }
  for (let y = b.y0; y <= b.y1; y++) {
    for (let i = y * w + b.x0, end = y * w + b.x1; i <= end; i++) {
      const curl = g.curl[i];
      let u = nx[i],
        v = ny[i];
      if (Math.abs(curl) > 0.012 && !wall[i] && !dissipating) {
        const gx = Math.abs(g.curl[i + 1]) - Math.abs(g.curl[i - 1]);
        const gy = Math.abs(g.curl[i + w]) - Math.abs(g.curl[i - w]);
        const f = (0.095 * curl) / Math.sqrt(gx * gx + gy * gy + 0.00001);
        u += gy * f;
        v -= gx * f;
      }
      vx[i] = wall[i] || wall[i + 1] ? 0 : clampSpeed(u);
      vy[i] = wall[i] || wall[i + w] ? 0 : clampSpeed(v);
    }
  }
}

/** MAC face fluxes: divergence and pressure gradient are a matched backward/forward pair. */
export function solveAirflow(g: AirflowGrid, b: ActiveWind, ports?: Float32Array, dissipating=false) {
  // The pressure stencil includes open ghost cells on every side. The west/north
  // faces live outside the interior loop; include them in the matched gradient.
  if (ports || dissipating) {
    for (let i = 1; i < g.width-1; i++) g.vy[i] = 0;
    for (let i = g.width; i < g.vx.length-g.width; i+=g.width) g.vx[i] = 0;
  }
  advect(g,b,dissipating);
  const probe = stepProfiles.get(g);
  const start = probe ? performance.now() : 0;
  const { width: w, vx, vy, solidMask: wall, divergence: div } = g;
  let energy=0;
  let p = g.pressure,
    q = g.pressureNext;
  g.stencil.refresh(wall, g.maskRevision);
  const cached = g.stencil.ready(g.maskRevision);
  const inv = cached ? g.stencil.values : g.inverseNeighbors;
  for (let y = b.y0; y <= b.y1; y++) {
    for (let i = y * w + b.x0, end = y * w + b.x1; i <= end; i++) {
      div[i] = wall[i] ? 0 : vx[i] - vx[i - 1] + vy[i] - vy[i - w];
      if (!cached) inv[i] = pressureCoefficient(wall, i, w);
      if (ports) { div[i] -= ports[i]; energy += div[i]*div[i]; }
      else p[i] *= 0.7;
      g.pulse[i] *= 0.65;
    }
  }
  if (ports) {
    // Red-black SOR improves low-frequency convergence across a connected duct. Warm-start
    // the signed Poisson multiplier; no pressure estimate is derived from observed speed.
    // Normalize residual to the incoming divergence. Spend up to four extra sweeps
    // on a newly opened or obstructed duct, never an unbounded convergence loop.
    for(let sweep=0;sweep<20;sweep++) {
      let residual=0;
      for(let parity=0;parity<2;parity++)
      for(let y=b.y0;y<=b.y1;y++) for(let x=b.x0+((b.x0+y+parity)&1);x<=b.x1;x+=2) {
        const i=y*w+x;
        if(wall[i]) { p[i]=0;continue; }
        const rhs=p[i-1]+p[i+1]+p[i-w]+p[i+w]-div[i];
        const correction=inv[i]*rhs-p[i];
        if (sweep===15 && inv[i]) residual+=(correction*correction)/(inv[i]*inv[i]);
        p[i]+=1.68*correction;
      }
      if (sweep===15 && residual<=0.0016*energy) break;
    }
  } else for (let n = 0; n < 12; n++) {
    for (let y = b.y0; y <= b.y1; y++) {
      for (let i = y * w + b.x0, end = y * w + b.x1; i <= end; i++) {
        // Solid neighbors store zero; the open-face denominator supplies the Neumann boundary.
        q[i] = inv[i] * (p[i - 1] + p[i + 1] + p[i - w] + p[i + w] - div[i]);
      }
    }
    const temp = p;
    p = q;
    q = temp;
  }
  for (let y = b.y0; y <= b.y1; y++) {
    for (let i = y * w + b.x0, end = y * w + b.x1; i <= end; i++) {
      vx[i] = wall[i] || wall[i + 1] ? 0 : clampSpeed(vx[i] - p[i + 1] + p[i]);
      vy[i] = wall[i] || wall[i + w] ? 0 : clampSpeed(vy[i] - p[i + w] + p[i]);
    }
  }
  if (ports && b.x0===1) for (let y=b.y0;y<=b.y1;y++) {
    const i=y*w;
    vx[i]=wall[i] || wall[i+1] ? 0 : clampSpeed(-p[i+1]);
  }
  if (ports && b.y0===1) for (let x=b.x0;x<=b.x1;x++) {
    vy[x]=wall[x] || wall[x+w] ? 0 : clampSpeed(-p[x+w]);
  }
  if (probe) probe.pressureMs += performance.now()-start;
}
