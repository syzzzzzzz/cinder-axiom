import { SimulationEngine } from '../core/SimulationEngine';
import {
  CRYSTAL, FIRE, LAVA, METAL, OBSIDIAN, OIL, PRISM_CRYSTAL,
  SAND, SMOKE, STONE, WATER, WOOD, W, H,
} from '../core/materials';
import { RigidBodySystem } from '../physics/RigidBody2D';
import { LightField } from '../render/LightField';
import { WebGLRenderer } from '../render/WebGLRenderer';
import { QUALITY_PROFILES } from './QualityProfiles';

/** Full 480x270 ULTRA optical & physical calibration scene: 5-level RC, multi-bounce GI,
 * 24-step SSR liquid reflections, prism caustics, thermal boiling and rigid splashes. */
export function bootScene(canvas: HTMLCanvasElement) {
  const width = W, height = H;
  const sim = new SimulationEngine(width, height), w = sim.world;
  // Deterministic synchronous solver in the reference workload (no worker race).
  sim.airflow.stencil.enabled = false;
  let seed = 0x12c712b;
  const rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0);
  const bodies = new RigidBodySystem(w, sim.dirty);
  bodies.setBudget(24);

  // Carved subterranean hall: undulating ceiling, side walls, floor and three basins.
  for (let x = 0; x < width; ++x) {
    const ceil = 14 + Math.floor(Math.sin(x * .045) * 5 + Math.cos(x * .11) * 3);
    for (let y = 0; y < ceil; y++) w.set(x, y, y < 6 ? OBSIDIAN : STONE);
    const floor = height - 18 + Math.floor(Math.sin(x * .035) * 4);
    for (let y = floor; y < height; y++) w.set(x, y, y > height - 8 ? OBSIDIAN : STONE);
    if (x < 10 || x >= width - 10) {
      for (let y = ceil; y < floor; y++) w.set(x, y, STONE);
    }
    // Left forge basin: glowing lava bed with conductive metal divider and boiling pocket.
    if (x >= 16 && x < 144) {
      const depth = x < 98 ? 34 : 24;
      for (let y = floor - depth; y < floor; y++) w.set(x, y, x < 98 ? LAVA : WATER);
      if (x >= 96 && x <= 99) for (let y = floor - 36; y < floor; y++) w.set(x, y, METAL);
    }
    // Center wide mirror lagoon: deep water designed for 24-step SSR reflections.
    if (x >= 156 && x < 332) {
      for (let y = floor - 42; y < floor; y++) w.set(x, y, WATER);
    }
    // Right oil basin & ember hearth.
    if (x >= 344 && x < 464) {
      for (let y = floor - 32; y < floor; y++) w.set(x, y, OIL);
    }
    // Basin separator dams.
    if ((x >= 144 && x < 156) || (x >= 332 && x < 344)) {
      for (let y = floor - 46; y < floor; y++) w.set(x, y, STONE);
    }
  }

  // Carved stone arches & pillars casting crisp multi-bounce GI shadows onto the lagoon.
  for (const px of [148, 336]) {
    for (let y = 18; y < 126; y++) {
      for (let dx = -3; dx <= 3; dx++) w.set(px + dx, y, STONE);
    }
  }
  // Suspended prism crystal chandelier & refracting lenses above the central water lagoon.
  for (const [cx, cy, r] of [[204, 118, 12], [244, 102, 15], [284, 118, 12]]) {
    for (let dy = -r; dy <= r; dy++) {
      const span = r - Math.abs(dy);
      for (let dx = -span; dx <= span; dx++) {
        w.set(cx + dx, cy + dy, Math.abs(dx) + Math.abs(dy) >= r - 1 ? CRYSTAL : PRISM_CRYSTAL);
      }
    }
  }
  // Upper sand & metal aqueduct ledges for continuous cascading powder.
  for (let x = 36; x < 126; x++) {
    for (let y = 52; y < 56; y++) w.set(x, y, METAL);
    if (x > 44 && x < 118) for (let y = 38 + (rand() % 4); y < 52; y++) w.set(x, y, SAND);
  }
  for (let x = 356; x < 444; x++) {
    for (let y = 58; y < 62; y++) w.set(x, y, METAL);
    if (x > 364 && x < 436) for (let y = 44 + (rand() % 4); y < 58; y++) w.set(x, y, SAND);
  }

  // Extract 16 staggered rigid blocks tumbling into the reflective water & oil pools.
  for (let j = 0; j < 16; j++) {
    const cells = new Int32Array(36);
    const bx = 166 + (j % 8) * 34 + (j >= 8 ? 10 : 0);
    const by = j < 8 ? 58 + (j % 3) * 14 : 136 + (j % 2) * 14;
    const mat = j % 3 === 0 ? CRYSTAL : j % 2 === 0 ? WOOD : STONE;
    for (let i = 0; i < 36; i++) {
      const x = Math.min(width - 14, bx + (i % 6));
      const y = by + Math.floor(i / 6);
      w.set(x, y, mat);
      cells[i] = x + y * width;
    }
    bodies.extract(cells, ((j & 1) ? 0.22 : -0.22), 0.55 + (j % 3) * 0.18, (j & 1) ? 0.03 : -0.03);
  }

  sim.dirty.curr.rect(0, 0, width - 1, height - 1);
  canvas.width = width;
  canvas.height = height;
  const field = new LightField(w, sim.particles);
  field.resize(width, height);
  field.setRigidSource(bodies);
  field.refresh(0, 0);

  const renderer = new WebGLRenderer(canvas, field, document.createElement('p'));
  renderer.setQualityProfile(QUALITY_PROFILES.ULTRA);
  renderer.backend = 'rc';
  renderer.multiBounceGI = true;
  const opts = { mode: 0, ambient: 0.055, rays: 32, heat: true };

  function step() {
    const t = sim.ticks;
    // Left forge fire & right oil-surface embers + falling sand/water streams.
    for (let x = 22; x < 34; x++) w.set(x, 86 + (t & 1), FIRE);
    for (let x = 398; x < 414; x++) w.set(x, 114 + (t & 1), t % 3 === 0 ? SMOKE : FIRE);
    for (let x = 186; x < 194; x++) w.set(x, 30, WATER);
    for (let x = 294; x < 302; x++) w.set(x, 30, SAND);
    sim.dirty.paint(28, 86);
    sim.dirty.paint(406, 114);
    sim.dirty.paint(190, 32);
    sim.dirty.paint(298, 32);
    sim.step();
    bodies.step(sim.airflow);
  }

  function draw() {
    const t = sim.ticks * 0.08;
    field.refresh(0, 0);
    // Multi-colored dynamic point lamps sweeping over prism lenses & reflective water.
    field.point(58 + Math.sin(t) * 14, 154, 255, 132, 48, 88);
    field.point(124, 146 + Math.cos(t * 1.1) * 8, 255, 190, 96, 72);
    field.point(204 + Math.cos(t) * 18, 84 + Math.sin(t * 1.3) * 10, 96, 224, 255, 86);
    field.point(244 + Math.sin(t * 0.9) * 22, 68, 255, 210, 120, 92);
    field.point(284 + Math.cos(t * 1.2) * 18, 84 - Math.sin(t) * 10, 255, 118, 210, 86);
    field.point(244, 166 + Math.sin(t * 1.4) * 6, 110, 240, 255, 78);
    field.point(404 + Math.sin(t * 0.8) * 18, 132, 255, 110, 44, 86);
    field.point(438, 174, 255, 162, 68, 68);
    renderer.upload();
    renderer.draw(sim.ticks * (1000 / 60), opts, false);
  }

  function stressPulse(level: number) {
    const t = sim.ticks;
    if (level < 2) return;
    // Inject extra active lava/fire/water/sand turbulence across the hall at higher stress levels.
    const x1 = 44 + ((t * 17) % 88);
    const x2 = 172 + ((t * 23) % 144);
    const x3 = 356 + ((t * 19) % 88);
    for (let dx = 0; dx < level * 2; dx++) {
      w.set(x1 + dx, 76, LAVA);
      w.set(x2 + dx, 36, (t & 1) ? WATER : SAND);
      w.set(x3 + dx, 84, FIRE);
    }
    sim.dirty.paint(x1 + level, 76);
    sim.dirty.paint(x2 + level, 36);
    sim.dirty.paint(x3 + level, 84);
  }

  return {
    renderer,
    step,
    draw,
    stressPulse,
    dispose() {
      sim.airflow.stencil.dispose();
      renderer.dispose();
    },
  };
}
