import type { GridWorld } from '../core/GridWorld';
import type { SimulationEngine } from '../core/SimulationEngine';
import { AIR, METAL, OIL } from '../core/materials';
import type { LightField } from '../render/LightField';

export const WIND_TUNNEL = 20;
export type TestSection = 'cylinder' | 'wing' | 'venturi';
export type WindTool = 'blower' | 'suction' | 'rake';
export type WindPower = 1 | 2 | 3;
export type WindThermal = 'ambient' | 'hot' | 'cold';
export interface Fixture {
  kind: WindTool; x: number; y: number; angle: number; power: WindPower; thermal: WindThermal;
}
export const TEST_CENTER = { x: 236, y: 132 };
function box(w: GridWorld, x: number, y: number, width: number, height: number, mat: number) {
  for (let j = y; j < y + height; j++) for (let i = x; i < x + width; i++) w.set(i, j, mat);
}
/** The same editable solid masks are used by simulation, illumination and the pressure solver. */
export function specimenSolid(section: TestSection, x: number, y: number) {
  const dx = x - TEST_CENTER.x, dy = y - TEST_CENTER.y;
  if (section === 'cylinder') return dx * dx + dy * dy <= 16 * 16;
  if (section === 'wing') {
    const t = (dx + 39) / 78;
    if (t < 0 || t > 1) return false;
    const half = 17 * Math.sqrt(t) * (1 - t);
    return Math.abs(dy - dx * 0.19 + half * 0.45) <= half;
  }
  if (x < 160 || x > 315 || Math.abs(dy) > 42) return false;
  const fraction = Math.max(0, Math.min(1, (x - 160) / 53, (315 - x) / 54));
  return Math.abs(dy) >= 42 - 26 * fraction;
}
export function seedWindTunnel(w: GridWorld, section: TestSection = 'cylinder') {
  // Painted observation-room shell and indexed ruler: decoration, never a flow source or a solid.
  for (let y = 0; y < w.height; y++) for (let x = 0; x < w.width; x++) {
    const inside = y >= 90 && y < 175 && x >= 18 && x < 462;
    const seam = (y % 32 === 0 || (x + ((y >> 5) & 1) * 24) % 48 === 0) ? -4 : 0;
    const frame = y > 183 && y < 248 && Math.abs((x % 78) - (y - 181)) < 2 ? 9 : 0;
    const ruler = inside && y >= 171 && x % 10 === 0 && (x % 50 === 0 || y > 173) ? 28 : 0;
    const val = inside ? 32 + ruler : 24 + seam + frame;
    w.bgColorRGBA[y*w.width+x] = (0xff000000 | (val+13)<<16 | (val+10)<<8 | val) >>> 0;
  }
  box(w, 18, 83, 444, 7, METAL);
  box(w, 18, 175, 444, 7, METAL);
  for (const x of [22, 452]) box(w, x, 182, 6, w.height - 182, METAL);
  for (let y = 90; y <= 174; y++) for (let x = 131; x <= 341; x++) {
    if (specimenSolid(section, x, y)) w.set(x, y, METAL);
  }
  // An unlit shallow dish keeps the aerodynamic baseline isothermal until deliberately ignited.
  box(w, 333, 168, 28, 7, METAL);
  box(w, 336, 168, 22, 4, AIR);
  box(w, 336, 170, 22, 2, OIL);
}
export function standardFixtures(): Fixture[] {
  const devices: Fixture[] = [];
  for (const y of [106, 132, 158]) {
    devices.push({ kind: 'blower', x: 44, y, angle: 0, power: 3, thermal: 'ambient' });
    devices.push({ kind: 'suction', x: 436, y, angle: Math.PI, power: 3, thermal: 'ambient' });
  }
  devices.push({ kind: 'rake', x: 62, y: 132, angle: 0, power: 2, thermal: 'ambient' });
  return devices;
}
export function installFixture(sim: SimulationEngine, slot: number, f: Fixture) {
  sim.airflow.devices.set(slot, f.kind, f.x, f.y, f.angle, f.power, f.thermal);
}
export function lightWindTunnel(f: LightField) {
  f.point(72, 90, 122, 210, 213, 34);
  f.point(230, 87, 158, 193, 210, 32);
  f.point(348, 172, 246, 173, 86, 21);
  f.point(426, 90, 135, 202, 219, 32);
}
