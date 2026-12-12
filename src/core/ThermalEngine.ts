import { stepProfiles } from './StepProfile';
import { thermalArena, thermalKernel } from '../physics/WasmThermal';
import { ClimateCadence, CLIMATE_EPS } from './ClimateCadence';
import type { GridWorld } from './GridWorld';
import { Rects, type DirtyChunkManager } from './DirtyChunkManager';
import type { Chemistry } from './Chemistry';
import * as M from './materials';

const K = new Float32Array(M.MATERIAL_COUNT * M.MATERIAL_COUNT);
for (let a = 0; a < M.MATERIAL_COUNT; a++) {
  for (let b = 0; b < M.MATERIAL_COUNT; b++) {
    const ka = M.thermalConductivity[a], kb = M.thermalConductivity[b];
    // Insulating composite interfaces have series resistance (harmonic mean).
    const face = M.properties[a].insulatingFace || M.properties[b].insulatingFace
      ? 2*ka*kb/Math.max(1e-9,ka+kb) : (ka+kb)*.5;
    K[a * M.MATERIAL_COUNT + b] = Math.min(
      face,
      0.24,
      0.24 * Math.min(M.heatCapacity[a], M.heatCapacity[b]),
    );
  }
}

/** Same oriented conductive face and deadband as the committed field stencil, in model energy/tick. */
export function conductiveFace(w:GridWorld,i:number,j:number) {
  const dt=(w.temp[i]+w.tempFraction[i])-(w.temp[j]+w.tempFraction[j]);
  return Math.abs(dt)>.125?dt*K[w.mat[i]*M.MATERIAL_COUNT+w.mat[j]]:0;
}
const inverseC = Float32Array.from(M.heatCapacity, (cap) => 1 / cap);
// Compile the nearest implemented boundary in each direction once. A finite threshold without
// a target (e.g. an evaporation rule handled by mixture chemistry) is not a pure phase edge.
const count = M.MATERIAL_COUNT;
const risingTarget = new Int16Array(count).fill(-1), fallingTarget = new Int16Array(count).fill(-1);
const upper = new Float32Array(count).fill(Infinity), lower = new Float32Array(count).fill(-Infinity);
const risingLatent = new Float32Array(count), fallingLatent = new Float32Array(count);
for (let m = 0; m < count; ++m) {
  const p = M.properties[m];
  if (p.meltTo != null && p.meltTo >= 0) {
    upper[m] = p.meltTemp; risingTarget[m] = p.meltTo; risingLatent[m] = M.latentFusion[m];
  }
  if (p.boilTo != null && p.boilTo >= 0 && p.boilTemp < upper[m]) {
    upper[m] = p.boilTemp; risingTarget[m] = p.boilTo; risingLatent[m] = M.latentVaporization[m];
  }
  if (p.sublimateTo != null && p.sublimateTemp < upper[m]) {
    upper[m] = p.sublimateTemp; risingTarget[m] = p.sublimateTo; risingLatent[m] = M.latentVaporization[m];
  }
  if (p.freezeTo != null && p.freezeTo >= 0) {
    lower[m] = p.freezeTemp; fallingTarget[m] = p.freezeTo; fallingLatent[m] = M.latentFusion[m];
  }
  if (p.condenseTo != null && p.condenseTo >= 0 && p.condenseTemp > lower[m]) {
    lower[m] = p.condenseTemp; fallingTarget[m] = p.condenseTo; fallingLatent[m] = M.latentVaporization[m];
  }
}

/**
 * A 4-neighbour explicit finite-volume stencil on the cell-centred grid (°C, one fixed tick).
 * Each face moves the SAME heat to and from its two cells. Different heat capacities only
 * enter when converting energy into temperature. Missing neighbours have insulated boundaries.
 * The frozen input state and additive tempNext lane make iteration order irrelevant.
 */
export class ThermalEngine {
  enhancedMetal = false;
  private metalPass = 0;
  private readonly work: Rects;
  /** Dedicated thermal wake bounds, separate from moving CA pixels and game triggers. */
  private lastClimate?: GridWorld['depthGradient'];
  private climateCadence?: ClimateCadence;
  visitedCells = 0;
  readonly active: Rects;
  readonly phaseChanges = new Uint32Array(M.MATERIAL_COUNT);
  updatedCells = 0;
  private diffusionEnabled = true;
  setDiffusionEnabled(enabled: boolean) {
    if (this.diffusionEnabled === enabled) return;
    this.diffusionEnabled = enabled;
    if (enabled) this.active.rect(0, 0, this.world.width - 1, this.world.height - 1);
  }
  get diffusionActive() { return this.diffusionEnabled; }
  constructor(
    private readonly world: GridWorld,
    private readonly dirty: DirtyChunkManager,
    private readonly chemistry: Chemistry,
  ) {
    this.work = new Rects(world.width, world.height);
    this.active = new Rects(world.width, world.height);
    this.active.chunks = dirty.chunks;
    this.active.wakeOnOverlap = true;
  }

  configureClimate() {
    this.lastClimate = this.world.depthGradient;
    this.climateCadence = new ClimateCadence(this.world);
    this.world.climateRepaint = (x, y) => this.active.rect(x, y, x, y, false);
  }
  clear() {
    this.lastClimate = this.climateCadence = undefined;
    this.world.climateRepaint = this.world.settleClimate = this.world.resetClimateAge = undefined;
    this.enhancedMetal = false;
    this.updatedCells = 0;
    this.world.observations.reset();
    this.phaseChanges.fill(0);
    this.work.clear();
    this.active.clear();
  }

  /** External optical input pays into the real sensible/latent solver, not a separate visual temperature. */
  depositEnergy(x: number, y: number, energy: number) {
    return energy>0?this.exchangeEnergy(x,y,energy):0;
  }
  /** Signed joules in simulation units: exchange instead of discarding the extracted heat. */
  exchangeEnergy(x:number,y:number,energy:number) {
    const w = this.world;
    x = Math.floor(x);
    y = Math.floor(y);
    if (!Number.isFinite(energy) || !energy || !Number.isFinite(x) || !Number.isFinite(y)) return 0;
    if (x < 0 || y < 0 || x >= w.width || y >= w.height) return 0;
    const i = y*w.width+x;
    w.settleClimate?.(i);
    const cap = M.heatCapacity[w.mat[i]], t = w.temp[i]+w.tempFraction[i];
    const admitted = Math.max((-273-t)*cap, Math.min(energy, (32000 - t)*cap));
    if (!admitted) return 0;
    const target = t+admitted/cap;
    w.temp[i] = Math.round(target);
    w.tempFraction[i] = target-w.temp[i];
    this.active.rect(x,y,x,y);
    this.dirty.paint(x,y);
    return admitted;
  }

  /** Consume/release local latent energy on a phase plateau; reverse flux unwinds partial melting. */
  private advancePhase(i: number, m: number, t: number, upperT: number, lowerT: number) {
    const w = this.world;
    // Contact quenching takes priority over boiling within the same operator-split tick.
    if (m === M.CRYO_GEL) {
      const x = i % w.width;
      if ((x && w.mat[i-1] === M.LAVA) || (x+1 < w.width && w.mat[i+1] === M.LAVA)
        || w.mat[i-w.width] === M.LAVA || w.mat[i+w.width] === M.LAVA) return t;
    }
    const debt = w.phaseHeat[i];
    let sign = t > upperT ? 1 : t < lowerT ? -1 : 0;
    if (debt !== 0) sign = Math.sign(debt);
    if (!sign) return t;
    const up = sign > 0;
    const threshold = up ? upperT : lowerT;
    const cap = M.heatCapacity[m];
    if ((up ? risingTarget[m] : fallingTarget[m]) < 0) return t;
    const e = debt + (t - threshold) * cap;
    if (sign * e <= 0) {
      w.phaseHeat[i] = 0;
      return threshold + e / cap;
    }
    const latent = up ? risingLatent[m] : fallingLatent[m];
    if (sign * e < latent) {
      w.phaseHeat[i] = e;
      return threshold;
    }
    const target = up ? risingTarget[m] : fallingTarget[m];
    this.chemistry.changePhase(i, target);
    if (m === M.MOLTEN_GLASS && target === M.GLASS) w.observations.event('glassSolidified', i, m);
    this.phaseChanges[m]++;
    return threshold + (e - sign * latent) / M.heatCapacity[target];
  }

  private include(src: Rects, c: number, left: number, top: number, right: number, bottom: number) {
    this.work.rect(
      Math.max(left, src.x0[c] - 1),
      Math.max(top, src.y0[c] - 1),
      Math.min(right, src.x1[c] + 1),
      Math.min(bottom, src.y1[c] + 1),
    );
  }

  step(left = 0, top = 0, right = this.world.width - 1, bottom = this.world.height - 1,
    input = this.dirty.curr) {
    const w = this.world,
      r = this.work,
      width = w.width;
    this.visitedCells = this.updatedCells = 0;
    const climate = w.depthGradient;
    if (!input.count && !this.active.count && !climate) return false;
    r.clear();
    const cx0 = left >> 4,
      cx1 = right >> 4,
      cy0 = top >> 4,
      cy1 = bottom >> 4;
    for (let cy = cy0; cy <= cy1; cy++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const c = cy * r.cx + cx;
        if (input.x1[c] >= 0) this.include(input, c, left, top, right, bottom);
        if (this.active.x1[c] >= 0) this.include(this.active, c, left, top, right, bottom);
      }
    }
    if (climate) {
      if (this.lastClimate !== climate) this.configureClimate();
      this.climateCadence!.advance(r, left, top, right, bottom);
      this.climateCadence!.preflight(r, cx0, cy0, cx1, cy1);
    }
    this.lastClimate = climate;
    this.active.clear();
    const temp = w.temp,
      fraction = w.tempFraction,
      mat = w.mat;
    const deltaHeat = w.tempNext,
      latent = w.phaseHeat;
    const witness = w.observations;
    const probe = stepProfiles.get(w);
    if (probe) probe.fluxStart = performance.now();
    // Compute east and south fluxes once; clip insulating outer faces and active-region seams.
    const kernel = this.diffusionEnabled ? thermalKernel(w) : undefined;
    const native = this.diffusionEnabled && kernel?.tryFlux(w, r, K, witness, left, top, right, bottom);
    if (this.diffusionEnabled && !native) {
      for (let cy = cy0; cy <= cy1; cy++) {
        for (let cx = cx0; cx <= cx1; cx++) {
          const c = cy * r.cx + cx;
          const x1 = r.x1[c],
            y1 = r.y1[c];
          if (x1 < 0) continue;
          const x0 = r.x0[c],
            y0 = r.y0[c],
            ce = c + 1,
            cs = c + r.cx;
          const east = cx < cx1 && r.x0[ce] === x1 + 1 && r.x1[ce] >= x1 + 1;
          const south = cy < cy1 && r.y0[cs] === y1 + 1 && r.y1[cs] >= y1 + 1;
          for (let y = y0; y <= y1; y++) {
            const row = y * width;
            const eastEnd = row + x1 + (east && y >= r.y0[ce] && y <= r.y1[ce] ? 1 : 0);
            const southStart = y < y1 ? row + x0 : south ? row + r.x0[cs] : w.size;
            const southEnd = y < y1 ? row + x1 : south ? row + r.x1[cs] : -1;
            for (let i = row + x0, end = row + x1; i <= end; i++) {
              const t = temp[i] + fraction[i],
                mi = mat[i] * M.MATERIAL_COUNT;
              let q = 0;
              if (i < eastEnd) {
                const d = temp[i + 1] + fraction[i + 1] - t;
                if (d < -0.125 || d > 0.125) {
                  const face = d * K[mi + mat[i + 1]];
                  if (witness && (mat[i] === M.METAL || mat[i+1] === M.METAL)) witness.flux(i,i+1,face);
                  q = face;
                  deltaHeat[i + 1] -= face;
                }
              }
              if (i >= southStart && i <= southEnd) {
                const j = i + width,
                  d = temp[j] + fraction[j] - t;
                if (d < -0.125 || d > 0.125) {
                  const face = d * K[mi + mat[j]];
                  if (witness && (mat[i] === M.METAL || mat[j] === M.METAL)) witness.flux(i,j,face);
                  q += face;
                  deltaHeat[j] -= face;
                }
              }
              deltaHeat[i] += q;
            }
          }
        }
      }
      kernel?.recordTs();
    }
    if (probe) probe.fluxEnd = performance.now();
    const arena = native && climate ? thermalArena(w) : undefined;
    const air = arena?.air?.latent === latent ? arena?.air : undefined;
    const climateStep = air && this.climateCadence;
    if (air && climate && climateStep && kernel) {
      const begin = performance.now();
      kernel.stats.ownershipBytes += climateStep.shareLedger(air.last, air.previous);
      air.rows.set(climate.temperature);
      kernel.stats.copyInBytes += air.rows.byteLength;
      kernel.stats.preparationMs += performance.now() - begin;
    }
    // Additional disjoint metal bonds exchange equal and opposite energy AFTER the stable stencil.
    const metalPass = this.metalPass++ & 3;
    let changed = false;
    for (let cy = cy0; cy <= cy1; cy++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const c = cy * r.cx + cx;
        if (r.x1[c] < 0) continue;
        const x0 = r.x0[c],
          x1 = r.x1[c],
          y0 = r.y0[c],
          y1 = r.y1[c];
        this.visitedCells += (x1-x0+1)*(y1-y0+1);
        if (air && arena && climateStep && kernel && mat[y0 * width + x0] === M.AIR &&
            air.run(arena.base, x0, y0, x1, y1, inverseC[M.AIR], climateStep.phaseTick) === 1) {
          const out = air.result;
          kernel.stats.airTiles++;
          kernel.stats.airCells += (x1-x0+1) * (y1-y0+1);
          this.updatedCells += out[8];
          changed ||= out[9] !== 0;
          if (out[2] >= out[0]) {
            const edge = probe ? performance.now() : 0;
            this.active.rect(out[0], out[1], out[2], out[3], false);
            if (out[6] >= out[4]) this.dirty.chunks.wakeFootprint(out[4]-1, out[5]-1, out[6]+1, out[7]+1);
            if (probe) probe.edgeMs += performance.now() - edge;
          }
          continue;
        }
        let sx0 = x1+1, sy0 = y1+1, sx1 = -1, sy1 = -1;
        let minX = x1 + 1,
          maxX = -1,
          minY = y1 + 1,
          maxY = -1;
        for (let y = y0; y <= y1; y++) {
          const ambient = climate?.temperature[y], rise = climate?.boilingRise[y] ?? 0;
          for (let x = x0, i = y * width + x; x <= x1; x++, i++) {
            const m = mat[i],
              before = temp[i];
            // A localized heat input above ignition is visible before the next stencil cools the pixel.
            if (m === M.THERMITE && before >= M.autoIgnitionTemp[m]) this.chemistry.ignite(i);
            // External reservoir exchanges only with gas pixels. All heat entering a solid/liquid crosses a face.
            const gap = ambient !== undefined && m === M.AIR ? ambient - before - fraction[i] : 0;
            const climateFlux = Math.abs(gap) < CLIMATE_EPS ? 0 : gap*0.004;
            const delta = deltaHeat[i] * inverseC[m] + climateFlux;
            deltaHeat[i] = 0;
            if (climate && Math.abs(delta-climateFlux) >= 0.25) {
              sx0 = Math.min(sx0,x); sx1 = Math.max(sx1,x); sy0 = Math.min(sy0,y); sy1 = Math.max(sy1,y);
            }
            const t = before + fraction[i] + delta;
            if (witness && (t > 300 || t < -30)) witness.sample(i,t,this.chemistry.ticks);
            const upperT = m === M.WATER ? upper[m] + rise : upper[m];
            const lowerT = m === M.STEAM ? lower[m] + rise : lower[m];
            if (climate && m === M.AIR) this.climateCadence!.record(i, t);
            const phase = t > upperT || t < lowerT || latent[i] !== 0;
            if (!delta && !phase && t < M.autoIgnitionTemp[m]) {
              continue;
            }
            const after = phase ? this.advancePhase(i,m,t,upperT,lowerT) : t;
            const stored = Math.round(after);
            temp[i] = stored;
            fraction[i] = after - stored;
            if (after >= M.autoIgnitionTemp[w.mat[i]]) {
              const threshold = M.autoIgnitionTemp[m];
              const crossing = witness && delta > 0 && before < threshold && w.mat[i] === m;
              if (crossing) witness.beforeIgnition(i,m);
              this.chemistry.ignite(i);
              if (crossing) witness.afterIgnition(i);
            }
            if (before !== stored || m !== w.mat[i]) changed = true;
            this.updatedCells++;
            // Reservoir-only drift does not veto CA sleep. Real face flux, phases and inputs remain immediate.
            if (climate && m === M.AIR && Math.abs(delta-climateFlux) < 0.005) continue;
            if (Math.abs(delta) < 0.005 && before === stored && m === w.mat[i]) continue;
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
        if (this.enhancedMetal && this.diffusionEnabled) {
          const vertical = metalPass > 1, stride = vertical ? width : 1;
          for (let y = y0; y <= y1 - Number(vertical); y++) {
            for (let x = x0; x <= x1 - Number(!vertical); x++) {
              if (((vertical ? y : x) & 1) !== (metalPass & 1)) continue;
              const i = y * width + x, j = i + stride;
              if (mat[i] !== M.METAL || mat[j] !== M.METAL) continue;
              const a = temp[i] + fraction[i], b = temp[j] + fraction[j];
              const flow = (b - a) * 0.24;
              if (Math.abs(flow) < 0.01) continue;
              temp[i] = Math.round(a + flow);
              temp[j] = Math.round(b - flow);
              fraction[i] = a + flow - temp[i];
              fraction[j] = b - flow - temp[j];
              this.active.rect(x, y, x + Number(!vertical), y + Number(vertical));
              changed = true;
            }
          }
        }
        // The heat frontier runs regardless of CA residency. Only a substantial heat pulse
        // keeps the CA residency ring awake; actual phase/ignition writes separately wake their cells.
        if (maxX >= minX) {
          const edge = probe ? performance.now() : 0;
          this.active.rect(minX, minY, maxX, maxY, !climate);
          if (sx1 >= sx0) this.dirty.chunks.wakeFootprint(sx0-1,sy0-1,sx1+1,sy1+1);
          if (probe) probe.edgeMs += performance.now()-edge;
        }
      }
    }
    if (probe) probe.phaseEnd = performance.now();
    return changed;
  }
}
