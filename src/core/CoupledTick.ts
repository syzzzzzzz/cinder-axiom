import { hydrostaticFor } from '../physics/HydrostaticPressure';
import type { FieldCadence } from './FieldCadence';
import type { Rects } from './DirtyChunkManager';
import type { SimulationEngine } from './SimulationEngine';
import { stepProfiles, type StepProfile } from './StepProfile';
import type { WindEntrainment } from './WindEntrainment';

export interface CoupledOperator {
  shouldStep?(sim: SimulationEngine): boolean;
  stepFields(sim: SimulationEngine): void;
  stepChemistry?(sim: SimulationEngine): void;
}

const operators = new WeakMap<SimulationEngine['world'], CoupledOperator>();
export function setCoupledOperator(world: SimulationEngine['world'], operator?: CoupledOperator) {
  if (operator) operators.set(world, operator);
  else operators.delete(world);
}

function terrain(s: SimulationEngine, r: Rects, left: number, top: number, right: number, bottom: number,
  chemistry: boolean, probe?: StepProfile) {
  const w = s.world, width = w.width, pitch = r.cx;
  if (chemistry && probe) probe.chemistryStart = performance.now();
  const partialSleep = s.chunks.activeChunks < s.chunks.dirty.length;
  const c0 = left >> 4, c1 = right >> 4;
  for (let cy = top >> 4; r.count && cy <= bottom >> 4; cy++) for (let c = c0; c <= c1; c++) {
    const i = cy * pitch + c;
    if (r.x1[i] < 0 || (partialSleep && !s.chunks.isAwake(c << 4, cy << 4))) continue;
    const x0 = Math.max(left, r.x0[i]), x1 = Math.min(right, r.x1[i]);
    const y0 = Math.max(top, r.y0[i]), y1 = Math.min(bottom, r.y1[i]);
    if (chemistry) {
      if (probe && x1 >= x0 && y1 >= y0) probe.caCells += (x1 - x0 + 1) * (y1 - y0 + 1);
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) s.chemistry.cell(x, y);
    } else {
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) w.flags[y * width + x] &= 254;
    }
  }
  if (chemistry && probe) probe.chemistryEnd = performance.now();
}

function packets(s: SimulationEngine, r: Rects, left: number, top: number, right: number, bottom: number,
  probe?: StepProfile) {
  const pitch = r.cx, partialSleep = s.chunks.activeChunks < s.chunks.dirty.length;
  const c0 = left >> 4, c1 = right >> 4;
  if (r.count) for (let y = bottom; y >= top; y--) {
    const base = (y >> 4) * pitch, d = (y + s.ticks) & 1 ? 1 : -1;
    for (let c = d === 1 ? c0 : c1; c >= c0 && c <= c1; c += d) {
      const i = base + c;
      if (r.x1[i] < 0 || y < r.y0[i] || y > r.y1[i] || (partialSleep && !s.chunks.isAwake(c << 4, y))) continue;
      if (d > 0) {
        for (let x = Math.max(left, r.x0[i]), end = Math.min(right, r.x1[i]); x <= end; x++) s.cell(x, y, d);
      } else {
        for (let x = Math.min(right, r.x1[i]), end = Math.max(left, r.x0[i]); x >= end; x--) s.cell(x, y, d);
      }
    }
  }
  if (hydrostaticFor(s.world)?.step(s.dirty)) s.changed = true;
  if (probe) probe.caEnd = performance.now();
}

function particles(s: SimulationEngine, probe?: StepProfile) {
  s.explosions.flush();
  s.frameEvents.explosionCount = s.explosions.count;
  s.frameEvents.explosionRadius = s.explosions.radiusPeak;
  const { landed, ignited } = s.particles;
  if (probe) probe.particleStart = performance.now();
  s.particles.step(s.explosions.rigid);
  if (probe) probe.particleEnd = performance.now();
  if (s.chemistry.changed || s.explosions.count || landed !== s.particles.landed || ignited !== s.particles.ignited) {
    s.changed = true;
  }
}

function wind(s: SimulationEngine, input: Rects, entrainment: WindEntrainment, left: number, top: number,
  right: number, bottom: number) {
  s.airflow.step(left, top, right, bottom, s.thermal.active, input);
  if (s.airflow.surfaceWindActive) entrainment.wakeSurfaces(s);
}

function gas(s: SimulationEngine) {
  s.airflow.transport.step(s.thermal, s.ticks);
  s.atmosphere.step(s.ticks);
}

/** Sandbox fields opt in to a separable conservative tick; inactive worlds preserve Phase 13 ordering. */
export function advanceTick(s: SimulationEngine, fields: FieldCadence, entrainment: WindEntrainment,
  left: number, top: number, right: number, bottom: number,
  windLeft: number, windTop: number, windRight: number, windBottom: number) {
  const r = s.dirty.curr, probe = stepProfiles.get(s.world), coupled = operators.get(s.world);
  s.ticks++;
  s.chemistry.begin(s.ticks);
  s.explosions.begin();
  const input = fields.input(r, s.ticks);
  if (coupled && coupled.shouldStep?.(s) !== false) {
    const caStart = performance.now();
    terrain(s, r, left, top, right, bottom, false);
    packets(s, r, left, top, right, bottom, probe);
    s.phaseMs.ca = performance.now() - caStart;
    const airflowStart = performance.now();
    if (input) {
      wind(s, input, entrainment, windLeft, windTop, windRight, windBottom);
      gas(s);
    }
    s.phaseMs.airflow = performance.now() - airflowStart;
    coupled.stepFields(s);
    const thermalStart = performance.now();
    s.thermal.step(left, top, right, bottom, input ?? r);
    s.phaseMs.thermal = performance.now() - thermalStart;
    if (input) fields.pending.clear();
    coupled.stepChemistry?.(s);
    terrain(s, r, left, top, right, bottom, true, probe);
    particles(s, probe);
  } else {
    let start = performance.now();
    if (input) s.thermal.step(left, top, right, bottom, input);
    s.phaseMs.thermal = performance.now() - start;
    start = performance.now();
    if (input) {
      wind(s, input, entrainment, windLeft, windTop, windRight, windBottom);
      gas(s);
      fields.pending.clear();
    }
    s.phaseMs.airflow = performance.now() - start;
    start = performance.now();
    terrain(s, r, left, top, right, bottom, false);
    terrain(s, r, left, top, right, bottom, true, probe);
    particles(s, probe);
    packets(s, r, left, top, right, bottom, probe);
    s.phaseMs.ca = performance.now() - start;
  }
  s.breaches.update(s.ticks);
  s.dirty.advance();
}
