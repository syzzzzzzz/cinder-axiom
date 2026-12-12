import { SimulationEngine } from '../core/SimulationEngine';
import { W, H, WATER } from '../core/materials';
import { LightField } from '../render/LightField';
import { WebGLRenderer } from '../render/WebGLRenderer';
import { seedCathedralShowcase, seedStressShowcase } from '../ui/PresetsArena';
import { tickShowcase, showArenaLighting } from '../ui/Presets';
import { seedSteadyStress, stepSteadyStress } from '../ui/SteadyStress';

export type SceneKind = 'replay' | 'transient' | 'steady';
export type Backend = 'rc' | 'legacy';
export const replaySeed = 0x8aca739b;
const light = { mode: 0, ambient: .065, rays: 24, heat: true };

export function stateHash(sim: SimulationEngine) {
  let hash = 2166136261;
  const w = sim.world, a = sim.airflow, gas = sim.atmosphere;
  const lanes = [w.mat, w.flags, w.temp, w.tempFraction, w.phaseHeat, w.burn, w.life, w.charge,
    w.moisture,w.acidStrength,w.flowDir,a.vx,a.vy,a.pressure,gas.oxygen,gas.fuelGas,
    sim.particles.active.subarray(0,sim.particles.count)];
  for (const lane of lanes) {
    const bytes = new Uint8Array(lane.buffer, lane.byteOffset, lane.byteLength);
    for (const byte of bytes) hash = Math.imul(hash ^ byte, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function createBenchScene(canvas: HTMLCanvasElement, kind: SceneKind, backend: Backend, smoke: boolean) {
  const sim = new SimulationEngine(W, H), w = sim.world;
  const id = kind === 'replay' ? 14 : kind === 'transient' ? 15 : 16;
  if (kind === 'replay') seedCathedralShowcase(w);
  else if (kind === 'steady') seedSteadyStress(w);
  else seedStressShowcase(w);
  sim.dirty.curr.rect(0, 0, W - 1, H - 1);
  const field = new LightField(w, sim.particles);
  canvas.width = smoke ? 128 : W;
  canvas.height = smoke ? 80 : H;
  field.resize(canvas.width, canvas.height);
  field.refresh();
  const gl = new WebGLRenderer(canvas, field, document.createElement('p'));
  gl.backend = backend;
  let random = replaySeed;
  function input() {
    // Same world-space droplet gesture and PRNG stream, irrespective of real frame time.
    random = (Math.imul(1664525, random) + 1013904223) >>> 0;
    const x = 24 + random % 76, y = 54;
    w.set(x, y, WATER);
    sim.dirty.paint(x, y);
  }
  function step() {
    if (kind === 'steady') stepSteadyStress(sim, sim.ticks);
    else tickShowcase(sim, id);
    sim.step();
    field.refresh();
    showArenaLighting(field, sim, id);
    gl.upload();
    gl.draw(sim.ticks * (1000 / 60), light, false);
  }
  return { sim, gl, step, input, width: canvas.width, height: canvas.height };
}
