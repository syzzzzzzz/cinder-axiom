import type { BlastKind } from './TerrainHardness';
import { advanceTick } from './CoupledTick';
import { electromagneticFor, setElectromagnetism } from '../physics/ElectromagneticCoupling';
import { MaterialChanges, type MaterialChangeKind } from './MaterialChanges';
import { AtmosphereField } from '../physics/AtmosphereField';
import { Breaches } from './Breaches';
import { resistsMotion } from "./ViscousMotion";
import { seedWizardLab } from './WizardPreset';
import { seedCave } from './CavePreset';
import { seedFieldLab } from './FieldLabs';
import {
  AIR, STONE, SAND, WATER, WOOD, OIL, LAVA, ACID, STEAM, SPARK, METAL, GUNPOWDER, GLASS, FIRE,
  W, H, LIQUID, POWDER, GAS, phase, mobilePhase, density, flow, MOVED, ignition, conducts,
} from './materials';
import { Chemistry } from './Chemistry';
import { DETACHED } from './Acid';
import { riseSteam } from './SteamFlow';
import { gasSpace, gasDensity, gravityTarget } from './DensityMotion';
import { ThermalEngine } from './ThermalEngine';
import { WindEntrainment } from './WindEntrainment';
import { driftGas } from './GasAdvection';
import { AirflowField } from '../physics/AirflowField';
import { ParticlePool } from '../physics/ParticlePool';
import { Explosions } from '../physics/Explosions';
import { GridWorld } from './GridWorld';
import { DirtyChunkManager } from './DirtyChunkManager';
import { FieldCadence } from './FieldCadence';
export class SimulationEngine {
  private entrainment = new WindEntrainment();
  private fields!: FieldCadence;
  setFieldCadence(stride: 1 | 2) { this.fields.stride = stride; }
  world!: GridWorld;
  dirty!: DirtyChunkManager;
  get chunks() { return this.dirty.chunks; }
  particles!: ParticlePool;
  explosions!: Explosions;
  chemistry!: Chemistry;
  thermal!: ThermalEngine;
  airflow!: AirflowField;
  atmosphere!: AtmosphereField;
  readonly phaseMs = { ca: 0, thermal: 0, airflow: 0 };
  frameEvents!: Chemistry['events'];
  breaches!: Breaches;
  private readonly materialChanges = new MaterialChanges();
  readonly materialAudio = this.materialChanges.counts;
  readonly materialPoints = this.materialChanges.points;
  readonly recordMaterialAudio = (kind: MaterialChangeKind, x: number, y: number) => {
    this.world.observations.material(kind, x, y);
    this.materialChanges.record(kind, x, y);
  };
  private left = 0; private right = 0;
  private top = 0; private bottom = 0;
  private windLeft = 0; private windRight = 0;
  private windTop = 0; private windBottom = 0;
  constructor(width = W, height = H) { this.resize(width, height); }
  resize(width: number, height: number) {
    this.airflow?.stencil.dispose();
    this.entrainment=new WindEntrainment();
    this.fields = new FieldCadence(width, height);
    this.world = new GridWorld(width, height);
    this.dirty = new DirtyChunkManager(width, height);
    this.world.chunks = this.chunks;
    this.particles = new ParticlePool(this.world, this.dirty);
    this.explosions = new Explosions(this.world, this.dirty, this.particles);
    this.chemistry = new Chemistry(this.world, this.dirty, (i) => this.explosions.enqueue(i));
    this.chemistry.liftOil = i => this.particles.lift(i,0,-1.5);
    this.thermal = new ThermalEngine(this.world, this.dirty, this.chemistry);
    this.airflow = new AirflowField(this.world, this.dirty);
    this.atmosphere = new AtmosphereField(this.world, this.airflow, this.dirty, this.particles);
    this.chemistry.atmosphere = this.atmosphere;
    this.particles.atmosphere = this.explosions.atmosphere = this.atmosphere;
    this.explosions.airflow = this.particles.airflow = this.airflow;
    this.frameEvents = this.chemistry.events;
    this.chemistry.onMaterialChange = this.explosions.onMaterialChange = this.recordMaterialAudio;
    this.breaches = new Breaches(this.world);
    this.left = this.top = this.ticks = 0;
    this.right = width - 1;
    this.bottom = height - 1;
    this.windLeft = this.windTop = 0;
    this.windRight = Math.min(width - 1, W - 1);
    this.windBottom = Math.min(height - 1, H - 1);
    this.phaseMs.ca = this.phaseMs.thermal = this.phaseMs.airflow = 0;
    this.changed = true;
  }
  get recentBreaches() { return this.breaches.recentBreaches; }
  registerWeakPoint(x: number, y: number, width: number, height: number) {
    this.breaches.register(x, y, width, height);
  }
  markBreachSource(x: number, y: number, radius: number) {
    this.breaches.arm(x, y, radius, this.ticks);
  }
  isBreachKill(x: number, y: number) {
    return this.breaches.qualifies(x, y, this.ticks);
  }
  setActiveWindow(left: number, top: number, right: number, bottom: number) {
    const w = this.world,
      r = this.dirty.curr;
    const l = Math.max(0, Math.floor(left - 180)),
      t = Math.max(0, Math.floor(top - 340)),
      h = Math.min(w.width - 1, Math.ceil(right + 180)),
      b = Math.min(w.height - 1, Math.ceil(bottom + 180));
    // Dirty marks outside the camera halo may expire; wake newly exposed strips
    // in full on camera movement, but never wake an unchanged sleeping pool.
    if (l < this.left) r.rect(l, t, Math.min(h, this.left - 1), b);
    if (h > this.right) r.rect(Math.max(l, this.right + 1), t, h, b);
    if (t < this.top) r.rect(l, t, h, Math.min(b, this.top - 1));
    if (b > this.bottom) r.rect(l, Math.max(t, this.bottom + 1), h, b);
    this.left = l;
    this.right = h;
    this.top = t;
    this.bottom = b;
    // The wind field is camera-local; the much taller CA halo still lets offscreen reservoirs fall.
    this.windLeft = Math.max(0, Math.floor(left - 56));
    this.windTop = Math.max(0, Math.floor(top - 56));
    this.windRight = Math.min(w.width - 1, Math.ceil(right + 56));
    this.windBottom = Math.min(w.height - 1, Math.ceil(bottom + 56));
  }
  /** Half-open effect bounds against the same camera halo used by the CA solver. */
  intersectsActiveWindow(left: number, top: number, right: number, bottom: number) {
    return right > this.left && bottom > this.top && left <= this.right && top <= this.bottom;
  }
  ticks = 0;
  dispersion = 5;
  changed = true;
  get electromagnetism() { return electromagneticFor(this.world); }
  enableWorldElectromagnetism() { setElectromagnetism(this.world, true, true); }
  clear() {
    this.entrainment=new WindEntrainment();
    this.fields.pending.clear();
    this.breaches.reset();
    this.airflow.clear();
    this.atmosphere.clear();
    this.thermal.clear();
    this.phaseMs.ca = this.phaseMs.thermal = this.phaseMs.airflow = 0;
    setElectromagnetism(this.world, false);
    this.world.clear();
    this.dirty.curr.clear();
    this.dirty.next.clear();
    this.chemistry.resetSeed();
    this.particles.clear();
    this.explosions.clear();
    this.changed = true;
  }
  seed() {
    this.clear();
    for (let x = 30; x < W - 30; x++) {
      const floor = 221 + Math.floor(4 * Math.sin(x * 0.052) + 3 * Math.sin(x * 0.101));
      for (let y = floor; y < H; y++) this.world.set(x, y, STONE);
    }
    for (let y = 124; y < 230; y++)
      for (let x = 0; x < 6; x++) {
        this.world.set(35 + x, y, STONE);
        this.world.set(439 + x, y, STONE);
      }
    for (let x = 82; x < 205; x++)
      for (let y = 111; y < 116; y++) if (x < 143 || x > 155) this.world.set(x, y, WOOD);
    for (let x = 271; x < 401; x++)
      for (let y = 139; y < 145; y++) if (x < 334 || x > 345) this.world.set(x, y, WOOD);
    for (let y = 0; y < 30; y++) for (let x = -y; x <= y; x++) this.world.set(151 + x, 65 + y, SAND);
    for (let y = 98; y < 119; y++) for (let x = 307; x < 373; x++) this.world.set(x, y, WATER);
    this.dirty.curr.rect(0, 0, W - 1, H - 1);
  }
  private box(x: number, y: number, w: number, h: number, m: number) {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.world.set(i, j, m);
  }
  lab(preset: number) {
    if (preset === 0) return this.seed();
    this.clear();
    if (preset === 10 || preset === 11) {
      seedFieldLab(this.world, preset);
      this.dirty.curr.rect(0, 0, this.world.width - 1, this.world.height - 1);
      return;
    }
    if (preset === 6) {
      seedCave(this.world);
      this.dirty.curr.rect(0, 0, W - 1, H - 1);
      return;
    }
    if (preset === 7) {
      seedWizardLab(this.world);
      this.dirty.curr.rect(0, 0, W - 1, H - 1);
      return;
    }
    this.box(80, 208, 320, 8, STONE);
    this.box(80, 64, 7, 144, STONE);
    this.box(393, 64, 7, 144, STONE);
    if (preset === 1) {
      this.box(87, 142, 306, 22, WATER);
      this.box(87, 164, 306, 44, OIL);
    } else if (preset === 2) {
      this.box(80, 60, 320, 4, GLASS);
      this.box(87, 183, 306, 25, LAVA);
      this.box(146, 93, 189, 19, WATER);
    } else if (preset === 3) {
      this.box(98, 166, 96, 4, METAL);
      this.box(194, 174, 109, 34, WATER);
      this.box(109, 174, 85, 34, STONE);
      this.box(303, 191, 53, 17, STONE);
      this.box(303, 175, 49, 16, GUNPOWDER);
      // A terminal wall separates the dry payload from the conducting pool.
      this.box(303, 169, 1, 22, METAL);
      this.box(193, 170, 5, 31, METAL);
    } else if (preset === 4) {
      this.box(87, 175, 85, 33, STONE);
      this.box(172, 178, 132, 30, WOOD);
      this.box(304, 181, 89, 27, METAL);
      this.box(161, 139, 160, 20, ACID);
    }
    if (preset === 5) {
      this.box(167, 151, 4, 57, STONE);
      // A destructible overhang blocks airborne embers, not just the direct blast.
      this.box(105, 151, 65, 3, STONE);
      this.box(210, 178, 101, 5, WOOD);
      this.box(214, 183, 4, 25, WOOD);
      this.box(307, 183, 4, 25, WOOD);
      for (let n = 0; n < 4; n++) {
        const x = 218 + n * 18;
        this.box(x, 173, 6, 5, GUNPOWDER);
        this.box(x + 6, 176, 11, 2, WOOD);
      }
      for (let row = 0; row < 26; row++) this.box(260 - row, 152 + row, row * 2 + 1, 1, SAND);
      // Keep pockets visible beside the dune so chain timing is easy to see.
      for (let n = 0; n < 4; n++) this.box(218 + n * 18, 174, 6, 4, GUNPOWDER);
      this.box(329, 186, 41, 22, OIL);
      this.box(325, 182, 4, 26, WOOD);
      this.box(370, 182, 4, 26, WOOD);
      this.box(131, 196, 33, 12, OIL);
      this.box(127, 192, 4, 16, WOOD);
      this.box(204, 198, 19, 10, OIL);
      this.box(199, 195, 5, 13, WOOD);
      this.box(282, 177, 3, 4, GUNPOWDER);
    }
    this.dirty.curr.rect(0, 0, W - 1, H - 1);
  }
  brush(x: number, y: number, r: number, m: number, localReaction = false) {
    let edited = false;
    const w = this.world,
      W = w.width,
      H = w.height;
    for (let j = Math.max(0, y - r); j <= Math.min(H - 1, y + r); j++)
      for (let k = Math.max(0, x - r); k <= Math.min(W - 1, x + r); k++) {
        if ((j - y) ** 2 + (k - x) ** 2 > r * r) continue;
        const i = j * W + k,
          prior = w.mat[i],
          flags = w.flags[i];
        if (m === SPARK && conducts(prior))
          this.chemistry.energize(i, this.ticks + 1);
        else if ((m === SPARK || m === FIRE) && ignition[prior]) this.chemistry.ignite(i);
        else if (prior !== m && (m !== SPARK || prior === AIR)) w.set(k, j, m, localReaction);
        else continue;
        if (prior !== w.mat[i] || flags !== w.flags[i]) {
          this.dirty.paint(k, j);
          this.changed = true;
          edited = true;
        }
      }
    return edited;
  }
  line(x: number, y: number, bx: number, by: number, r: number, m: number) {
    const dx = Math.abs(bx - x),
      dy = -Math.abs(by - y),
      sx = x < bx ? 1 : -1,
      sy = y < by ? 1 : -1;
    let e = dx + dy;
    while (true) {
      this.brush(x, y, r, m);
      if (x === bx && y === by) break;
      const t = 2 * e;
      if (t >= dy) {
        e += dy;
        x += sx;
      }
      if (t <= dx) {
        e += dx;
        y += sy;
      }
    }
  }
  move(x: number, y: number, a: number, xx: number, yy: number, b: number) {
    if(this.airflow.drivesSurface(x,y)) this.entrainment.note(this,a,b,xx-x,yy-y);
    this.world.swap(a, b);
    this.world.flags[a] |= 1;
    this.world.flags[b] |= 1;
    this.dirty.touchMove(x, y, xx, yy);
    this.changed = true;
  }
  waterTrail(x: number, y: number, bx: number, by: number, r: number, carry: number, quick: boolean) {
    if (!quick) {
      this.line(x, y, bx, by, r, WATER);
      return 0;
    }
    const dx = bx - x,
      dy = by - y,
      len = Math.hypot(dx, dy);
    if (!len) return carry;
    const dab = Math.max(1, Math.round(r * 0.45)),
      spacing = dab * 2 + 5;
    let d = spacing - carry;
    for (; d <= len; d += spacing)
      this.brush(Math.round(x + (dx * d) / len), Math.round(y + (dy * d) / len), dab, WATER);
    return (len + carry) % spacing;
  }
  grainBlocked(x: number, y: number, xx: number, yy: number) {
    const bodies = this.explosions.rigid;
    if (!bodies?.count || !bodies.coversGrain(xx, yy)) return false;
    this.dirty.touch(x, y); // Retry against the next pose, including when the body moves clear.
    return true;
  }
  cell(x: number, y: number, dir: number) {
    const w = this.world,
      W = w.width,
      H = w.height,
      i = y * W + x,
      m = w.mat[i],
      p = w.flags[i] & DETACHED ? POWDER : mobilePhase[m];
    if (p === 0 || w.flags[i] & MOVED) return;

    if ((p===POWDER || p===LIQUID) && this.airflow.drivesSurface(x,y) && this.entrainment.step(this,x,y,i)) return;
    if (p === GAS && driftGas(this, x, y, i)) return;
    if (m === STEAM) {
      riseSteam(this, x, y, i);
      return;
    }
    if (p === LIQUID && w.flowDir[i]) dir = w.flowDir[i];
    // A buoyant packet below a denser liquid rises even when heavier than the ambient gas.
    if (y > 0 && (p === GAS || p === POWDER) && phase[w.mat[i - W]] === LIQUID &&
        density[m] < density[w.mat[i - W]] && !(w.flags[i - W] & MOVED)) {
      if (p === POWDER && this.grainBlocked(x, y, x, y-1)) return;
      this.move(x, y, i, x, y - 1, i - W); return;
    }
    const dy = p === GAS && gasDensity(w, i) <= density[AIR] ? -1 : 1,
      viscous = resistsMotion(w, x, y, i, this.ticks),
      ny = y + dy;
    if (ny >= 0 && ny < H) {
      for (let k = 0; k < 3; k++) {
        const xx = x + (k === 0 ? 0 : k === 1 ? dir : -dir);
        if (xx < 0 || xx >= W) continue;
        const side = w.mat[y * W + xx];
        if (k && !gasSpace[side]) continue;
        const j = ny * W + xx, t = w.mat[j];
        // A previously advected puff is compressible space, not a platform.
        // Moving heavy packets cannot be swapped twice in the same tick.
        const targetFree = t === AIR || !(w.flags[j] & MOVED) || (p !== GAS && gasSpace[t]);
        if (targetFree && gravityTarget(w, i, j, p, dy)) {
          if (viscous) { this.dirty.touch(x, y); return; }
          if (p === POWDER && (this.grainBlocked(x,y,xx,ny) || (k && this.grainBlocked(x,y,xx,y)))) continue;
          this.move(x, y, i, xx, ny, j);
          return;
        }
      }
    }
    if (p === LIQUID || p === GAS)
      for (let k = 0; k < 2; k++) {
        const d = k === 0 ? dir : -dir,
          max = m === WATER ? Math.round(flow[m] * this.dispersion / 5) : flow[m];
        let xx = x,
          drop = false;
        for (let n = 0; n < max; n++) {
          const q = xx + d;
          if (q < 0 || q >= W) break;
          const side = w.mat[y * W + q];
          if (side !== AIR && !(p === LIQUID && gasSpace[side])) break;
          xx = q;
          if (ny >= 0 && ny < H && gravityTarget(w, i, ny * W + xx, p, dy)) {
            drop = true;
            break;
          }
        }
        const head = y > 0 && phase[w.mat[i - W]] === LIQUID;
        if (xx !== x && (p === GAS || k === 0 || !w.flowDir[i] || drop || head)) {
          if (viscous) { this.dirty.touch(x, y); return; }
          const j = y * W + xx;
          this.move(x, y, i, xx, y, j);
          if (p === LIQUID) w.flowDir[j] = d;
          return;
        }
      }
  }
  /** A spell is logical game-pixel input; merge its one-shot event into this simulation tick. */
  explodeFromSpell(x: number, y: number, radius: number, power: number,
    kind?: BlastKind, fromX = x, fromY = y) {
    const before = this.explosions.count;
    this.explosions.triggerExplosion(x, y, radius, power, kind, fromX, fromY);
    if (this.explosions.count !== before) {
      this.frameEvents.explosionCount = this.explosions.count;
      this.frameEvents.explosionRadius = this.explosions.radiusPeak;
      this.dirty.curr.rect(x - radius - 2, y - radius - 2, x + radius + 2, y + radius + 2);
      this.changed = true;
    }
  }
  /** Advance one fixed simulation tick; inspect only dirty cells intersecting the current active window. */
  step() {
    advanceTick(this, this.fields, this.entrainment, this.left, this.top, this.right, this.bottom,
      this.windLeft, this.windTop, this.windRight, this.windBottom);
  }
}
