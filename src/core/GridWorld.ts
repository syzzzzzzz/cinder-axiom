import { PhysicalEventRing } from './PhysicalObservations';
import { AIR, W, H, color, meta, aging, startTemperature, PRISM_CRYSTAL, ACID, MUD } from './materials';
import { checkDimensions } from './GridDimensions';
import { swapResidentPacket } from './ResidentPacket';
/** Top-left-origin world pixels share row-major index y * width + x across the material and render lanes. */
export class GridWorld {
  readonly observations = new PhysicalEventRing(1);
  chunks?: import('./ChunkGrid').ChunkGrid;
  depthGradient?: import('./DepthGradient').DepthGradient;
  settleClimate?: (i: number) => void;
  climateRepaint?: (x: number, y: number) => void;
  resetClimateAge?: (i: number) => void;
  /** A renderer may witness a bounded number of material placements during async readback. */
  placementWitness?: { material: number; change(i: number): void };
  /** Optional lab observers. No field array, history or callback when no matching probes are attached. */
  tracePacket?: (x:number,y:number,bx:number,by:number,m:number,t:number)=>void;
  traceSwap?: (a:number,b:number)=>void;
  traceConversion?: (i:number,from:number,to:number)=>void;
  traceProcess?: (i:number,mask:number,joules:number)=>void;
  /** Optional fine indices for electromagnetic sources and electrically relevant packet movements. */
  materialPopulationChange?: (i: number, from: number, to: number) => void;
  materialPopulationMask?: Uint8Array;
  crystalOptics = false;
  onStructureCut?: (x:number,y:number,previous:number,next:number)=>void;
  private shellX = 0;
  private shellY = 0;
  /** Optional immutable outer ring for the macro tower only; sandbox worlds remain writable. */
  lockOuterShell(x: number, y: number) { this.shellX = x; this.shellY = y; }
  isBedrock(x: number, y: number) {
    return x < this.shellX || y < this.shellY || x >= this.width - this.shellX || y >= this.height - this.shellY;
  }
  mat!: Uint8Array;
  flags!: Uint8Array;
  burn!: Uint16Array;
  charge!: Uint32Array;
  life!: Uint8Array;
  /** All three lanes follow the material through swaps, extraction and deposition. */
  moisture!: Uint8Array;
  acidStrength!: Uint8Array;
  flowDir!: Int8Array;
  temp!: Int16Array;
  /** Signed sub-degree residual and accumulated phase enthalpy travel with a material pixel. */
  tempFraction!: Float32Array;
  phaseHeat!: Float32Array;
  /** Reused next-step sensible heat (pairwise flux accumulator); not a transported lane. */
  tempNext!: Float32Array;
  colorRGBA!: Uint32Array;
  lightMetaRGBA!: Uint32Array;
  bgColorRGBA!: Uint32Array;
  size = 0;
  width = 0;
  height = 0;
  constructor(width = W, height = H) {
    this.resize(width, height);
  }
  /** Replace all typed arrays together. Call on mode changes; cached views must be rebound afterwards. */
  resize(width: number, height: number) {
    checkDimensions(width, height);
    const n = width * height;
    // Allocate first: no partially replaced buffers if allocation fails.
    const next = {
      mat: new Uint8Array(n),
      flags: new Uint8Array(n),
      burn: new Uint16Array(n),
      charge: new Uint32Array(n),
      life: new Uint8Array(n),
      moisture: new Uint8Array(n),
      acidStrength: new Uint8Array(n),
      flowDir: new Int8Array(n),
      temp: new Int16Array(n),
      tempFraction: new Float32Array(n),
      phaseHeat: new Float32Array(n),
      tempNext: new Float32Array(n),
      colorRGBA: new Uint32Array(n),
      lightMetaRGBA: new Uint32Array(n),
      bgColorRGBA: new Uint32Array(n),
    };
    this.materialPopulationChange = this.materialPopulationMask = undefined;
    Object.assign(this, next);
    this.width = width;
    this.height = height;
    this.size = n;
    this.clear();
  }
  clear() {
    this.observations.clear(this.width);
    this.onStructureCut = undefined;
    this.depthGradient = undefined;
    this.climateRepaint = this.settleClimate = this.resetClimateAge = undefined;
    this.shellX = this.shellY = 0;
    this.crystalOptics = false;
    this.bgColorRGBA.fill(0);
    this.tempNext.fill(0);
    if (this.placementWitness || this.materialPopulationMask) {
      for (let y = 0; y < this.height; y++) for (let x = 0; x < this.width; x++) this.set(x, y, AIR);
      return;
    }
    // Equivalent to painting fresh air, including the per-pixel deterministic albedo.
    this.chunks?.wakeRect(0, 0, this.width - 1, this.height - 1);
    this.mat.fill(AIR);
    this.flags.fill(0);
    this.life.fill(aging[AIR]);
    this.moisture.fill(0);
    this.acidStrength.fill(0);
    this.flowDir.fill(0);
    this.temp.fill(startTemperature[AIR]);
    this.tempFraction.fill(0);
    this.phaseHeat.fill(0);
    this.burn.fill(0);
    this.charge.fill(0);
    this.lightMetaRGBA.fill(meta(AIR));
    for (let y = 0, i = 0; y < this.height; y++)
      for (let x = 0; x < this.width; x++) this.colorRGBA[i++] = color(AIR, x, y);
  }
  set(x: number, y: number, m: number, localReaction = false) {
    if (x < 0 || x >= this.width || y < 0 || y >= this.height) return;
    if (this.shellX && this.isBedrock(x, y)) return;
    const i = y * this.width + x;
    const previous = this.mat[i], witness = this.placementWitness;
    if (witness && (previous === witness.material || m === witness.material)) witness.change(i);
    if (localReaction) this.chunks?.wakeFootprint(x-1,y-1,x+1,y+1);
    else this.chunks?.wakePixel(x, y);
    this.mat[i] = m;
    this.flags[i] = 0;
    this.life[i] = aging[m];
    this.moisture[i] = m === MUD ? 32 : 0;
    this.acidStrength[i] = m === ACID ? 255 : 0;
    this.flowDir[i] = 0;
    this.temp[i] = startTemperature[m];
    this.tempFraction[i] = 0;
    this.phaseHeat[i] = 0;
    this.resetClimateAge?.(i);
    this.climateRepaint?.(x, y);
    this.burn[i] = 0;
    this.charge[i] = 0;
    this.colorRGBA[i] = color(m, x, y);
    this.lightMetaRGBA[i] = meta(m);
    if (previous !== m) {
      const mask = this.materialPopulationMask;
      if (mask && (mask[previous] || mask[m])) this.materialPopulationChange?.(i, previous, m);
      this.onStructureCut?.(x, y, previous, m);
    }
  }
  /** Committed material transformation (not painting, carriage, deposition or a failed reaction). */
  reactAt(x:number,y:number,m:number,wake=false){
    const watch=this.traceConversion;
    if(!watch){this.set(x,y,m,wake);return;}
    const i=y*this.width+x,prior=this.mat[i];this.set(x,y,m,wake);
    if(prior!==this.mat[i])watch(i,prior,this.mat[i]);
  }
  isRefractivePrism(x: number, y: number) {
    x = Math.floor(x);
    y = Math.floor(y);
    return x >= 0 && y >= 0 && x < this.width && y < this.height && this.mat[y * this.width + x] === PRISM_CRYSTAL;
  }
  swap(a: number, b: number) {
    if (this.shellX && (this.isBedrock(a % this.width, (a / this.width) | 0) ||
      this.isBedrock(b % this.width, (b / this.width) | 0))) return;
    this.settleClimate?.(a);
    this.settleClimate?.(b);
    const witness = this.placementWitness;
    if (witness && a !== b && (this.mat[a] === witness.material || this.mat[b] === witness.material)) {
      witness.change(a); witness.change(b);
    }
    this.traceSwap?.(a,b);
    const mask = this.materialPopulationMask;
    if (mask) {
      const m = this.mat[a], n = this.mat[b];
      if (m !== n && (mask[m] || mask[n])) {
        this.materialPopulationChange?.(a, m, n);
        this.materialPopulationChange?.(b, n, m);
      }
    }
    // A climate reset is observable between the sensible and latent lanes; leave that ordering to TS.
    if (!this.resetClimateAge && swapResidentPacket(this, a, b)) return;
    let t = this.mat[a];
    this.mat[a] = this.mat[b];
    this.mat[b] = t;
    t = this.flags[a];
    this.flags[a] = this.flags[b];
    this.flags[b] = t;
    t = this.life[a];
    this.life[a] = this.life[b];
    this.life[b] = t;
    t = this.moisture[a]; this.moisture[a] = this.moisture[b]; this.moisture[b] = t;
    t = this.acidStrength[a]; this.acidStrength[a] = this.acidStrength[b]; this.acidStrength[b] = t;
    t = this.flowDir[a]; this.flowDir[a] = this.flowDir[b]; this.flowDir[b] = t;
    t = this.temp[a];
    this.temp[a] = this.temp[b];
    this.temp[b] = t;
    t = this.tempFraction[a];
    this.tempFraction[a] = this.tempFraction[b];
    this.tempFraction[b] = t;
    this.resetClimateAge?.(a);
    this.resetClimateAge?.(b);
    t = this.phaseHeat[a];
    this.phaseHeat[a] = this.phaseHeat[b];
    this.phaseHeat[b] = t;
    t = this.colorRGBA[a];
    this.colorRGBA[a] = this.colorRGBA[b];
    this.colorRGBA[b] = t;
    t = this.burn[a];
    this.burn[a] = this.burn[b];
    this.burn[b] = t;
    t = this.charge[a];
    this.charge[a] = this.charge[b];
    this.charge[b] = t;
    t = this.lightMetaRGBA[a];
    this.lightMetaRGBA[a] = this.lightMetaRGBA[b];
    this.lightMetaRGBA[b] = t;
  }
}
