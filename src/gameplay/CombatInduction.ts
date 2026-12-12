import { AC_COIL, AIR } from '../core/materials';
import { GridWorld } from '../core/GridWorld';
import type { SimulationEngine } from '../core/SimulationEngine';
import { MagneticField } from '../physics/MagneticField';
import type { SpellTarget } from './WandCatalog';

const SIZE = 32, HALF = SIZE / 2;
type Pulse = { w: GridWorld; field: MagneticField };
const active = new WeakMap<GridWorld, Pulse>();

/** A short-range AC pulse solves the actual magnetic field in an insulating local window.
 * It is used only by an on-kill item affix, not once per enemy or every gameplay step. */
export function releaseCombatFlux(sim: SimulationEngine, x: number, y: number,
  targets: readonly SpellTarget[], killed: SpellTarget) {
  const w = sim.world, ox = Math.floor(x) - HALF, oy = Math.floor(y) - HALF;
  let p = active.get(w);
  if (!p) {
    const local = new GridWorld(SIZE, SIZE);
    p = { w: local, field: new MagneticField(local) };
    p.field.coilPeriod = 8;
    active.set(w, p);
  }
  let armed = false;
  const m = p.w.mat;
  for (let dy = 0; dy < SIZE; dy++) for (let dx = 0; dx < SIZE; dx++) {
    const ax = ox + dx, ay = oy + dy;
    const d = dy * SIZE + dx;
    m[d] = ax >= 0 && ay >= 0 && ax < w.width && ay < w.height ? w.mat[ay * w.width + ax] : AIR;
    if (m[d] === AC_COIL) m[d] = AIR;
    if (Math.abs(dx - HALF) <= 2 && Math.abs(dy - HALF) <= 2 && m[d] === AIR) {
      m[d] = AC_COIL;
      armed = true;
    }
  }
  if (!armed) return 0;
  p.field.coilAmplitude = 0;
  p.field.step(0);
  p.field.coilAmplitude = 12;
  p.field.step(4);
  let count = 0;
  for (const v of targets) {
    if (v === killed || v.dead || !(v.magneticArmor || (v.magneticAnchorTicks ?? 0) > 0)) continue;
    const a = v.x + v.width / 2 - ox, b = v.y + v.height / 2 - oy;
    if (Math.hypot(a - HALF, b - HALF) > 13) continue;
    const { rate } = p.field.flux({ x0: a - 2, x1: a + 2, y0: b - 2, y1: b + 2 });
    if (Math.abs(rate) <= 0.28) continue;
    if (v.vx !== undefined) v.vx += (a - HALF) * 0.13;
    if (v.vy !== undefined) v.vy -= 1;
    v.hurt(Math.min(12, Math.abs(rate)),'环境涡流');
    count++;
  }
  return count;
}
