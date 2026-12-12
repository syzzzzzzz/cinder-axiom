import { terrainStyle } from './TerrainTexture';
import { AIR, BURNING, ELECTRIC, WATER, OIL, MERCURY, CARBON_BLACK, W, H, SIZE,
  thermalEmission, meta as materialMeta } from '../core/materials';
import { CarbonTargets } from './CarbonTargets';
import { GridWorld } from '../core/GridWorld';
import { checkDimensions } from '../core/GridDimensions';
import { terrainAlbedo } from './TerrainAlbedo';
import { thermalEmissionRGB } from './ThermalEmission';
import type { RigidBodySystem } from '../physics/RigidBody2D';
import { EMBER, ParticlePool } from '../physics/ParticlePool';

export interface LightingOptions {
  mode: number;
  ambient: number;
  rays: number;
  heat: boolean;
}
export const lightOptions: LightingOptions = { mode: 0, ambient: 0.065, rays: 24, heat: true };

export type LocalAmbient = { ambientZone: Float32Array; ambientScale: number };
const noZone = new Float32Array(4);
export function bindLocalAmbient(gl: WebGL2RenderingContext,
  u: Record<string, WebGLUniformLocation | null>, source?: Partial<LocalAmbient>) {
  gl.uniform4fv(u.u_ambientZone, source?.ambientZone ?? noZone);
  gl.uniform1f(u.u_ambientScale, source?.ambientScale ?? 1);
}
export class LightField {
  readonly ambientZone = new Float32Array(4);
  ambientScale = 1;
  localAmbient(rect: { x: number; y: number; width: number; height: number; ambientScale: number } | undefined) {
    this.ambientScale = rect?.ambientScale ?? 1;
    if (!rect || this.ambientScale === 1) { this.ambientZone.fill(0); return; }
    const x = rect.x - this.ox, y = rect.y - this.oy;
    this.ambientZone.set([x,y,x+rect.width,y+rect.height]);
  }
  hot = false;
  hasReflectors = false;
  readonly carbon = new CarbonTargets();
  // Direct lamps have a guaranteed footprint; one-pixel emitters alone are too
  // small for stochastic rays to find reliably, especially while moving.
  readonly pointPositions = new Float32Array(16 * 4);
  readonly pointColors = new Float32Array(16 * 4);
  pointCount = 0;
  point(x: number, y: number, r: number, g: number, b: number, radius: number) {
    const W = this.width,
      H = this.height;
    const vx = Math.floor(x) - this.ox,
      vy = Math.floor(y) - this.oy;
    if (vx < 0 || vy < 0 || vx >= W || vy >= H || this.pointCount >= 16) return;
    this.emit(x, y, r, g, b);
    const k = 4 * this.pointCount++;
    this.pointPositions[k] = vx + 0.5;
    this.pointPositions[k + 1] = vy + 0.5;
    this.pointPositions[k + 2] = Math.min(95, Math.max(1, radius));
    this.pointColors[k] = r / 255;
    this.pointColors[k + 1] = g / 255;
    this.pointColors[k + 2] = b / 255;
  }
  readonly bounds = new Float32Array([W, H, -1, -1]);
  width = W;
  height = H;
  albedo = new Uint8Array(SIZE * 4);
  meta = new Uint8Array(SIZE * 4);
  private rigids?: RigidBodySystem;
  setRigidSource(rigids?: RigidBodySystem) { this.rigids=rigids; }
  private readonly rigidPixel=(x:number,y:number,rgba:number,light:number,mat:number,temp:number)=>{
    x=Math.floor(x)-this.ox;y=Math.floor(y)-this.oy;
    if(x<0||x>=this.width||y<0||y>=this.height)return;
    const k=(y*this.width+x)*4,a=this.albedo,m=this.meta;
    a[k]=rgba;a[k+1]=rgba>>>8;a[k+2]=rgba>>>16;a[k+3]=255;
    this.paintMeta(k,mat,light,temp);
    if(m[k]>6||m[k+1]>6||m[k+2]>6)this.include(x,y);
  };
  private ox = 0;
  private oy = 0;
  constructor(
    private world: GridWorld,
    private pool: ParticlePool,
  ) {}
  resize(width: number, height: number) {
    checkDimensions(width, height);
    if (width === this.width && height === this.height) return;
    const n = width * height * 4,
      albedo = new Uint8Array(n),
      meta = new Uint8Array(n);
    this.albedo = albedo;
    this.meta = meta;
    this.width = width;
    this.height = height;
    this.bounds.set([width, height, -1, -1]);
    this.ox = this.oy = this.pointCount = 0;
    this.hot = false;
  }
  setSource(world: GridWorld, pool: ParticlePool) {
    this.world = world;
    this.pool = pool;
  }
  private include(x: number, y: number) {
    const b = this.bounds;
    b[0] = Math.min(b[0], x);
    b[1] = Math.min(b[1], y);
    b[2] = Math.max(b[2], x + 1);
    b[3] = Math.max(b[3], y + 1);
  }
  private glow(k: number, r: number, g: number, b: number) {
    const a = this.meta;
    a[k] = Math.max(a[k], r);
    a[k + 1] = Math.max(a[k + 1], g);
    a[k + 2] = Math.max(a[k + 2], b);
  }
  private paintMeta(k: number, material: number, packed: number, temperature: number) {
    // Don't mask explicitly painted emissive decoration on an incandescent surface.
    const hotSurface = thermalEmission[material];
    const isDefault = hotSurface && ((packed ^ materialMeta(material)) & 0xffffff) === 0;
    const light = isDefault ? 0 : packed, m = this.meta;
    m[k]=light; m[k+1]=light>>>8; m[k+2]=light>>>16; m[k+3]=packed>>>24;
    if (hotSurface && temperature > 525) {
      const glow = thermalEmissionRGB(temperature);
      this.glow(k,glow&255,(glow>>>8)&255,(glow>>>16)&255);
    }
  }
  emit(x: number, y: number, r: number, g: number, b: number) {
    const W = this.width,
      H = this.height;
    x = Math.floor(x) - this.ox;
    y = Math.floor(y) - this.oy;
    if (x < 0 || x >= W || y < 0 || y >= H) return;
    this.glow((y * W + x) * 4, r, g, b);
    if (Math.max(r, g, b) > 6) this.include(x, y);
    if (r > 167 && r > g * 1.6 && r > b * 2.8) this.hot = true;
  }
  refresh(originX = 0, originY = 0) {
    const W = this.width,
      H = this.height;
    this.ox = Math.max(0, Math.min(Math.max(0, this.world.width - W), Math.floor(originX)));
    this.oy = Math.max(0, Math.min(Math.max(0, this.world.height - H), Math.floor(originY)));
    const w = this.world,
      a = this.albedo,
      m = this.meta, style = terrainStyle(w);
    this.hot = false;
    this.hasReflectors = false;
    this.carbon.begin(this.ox,this.oy,W,H);
    this.pointCount = 0;
    this.bounds[0] = W;
    this.bounds[1] = H;
    this.bounds[2] = this.bounds[3] = -1;
    for (let y = 0, k = 0; y < H; y++)
      for (let x = 0, i = (y + this.oy) * w.width + this.ox; x < W; x++, i++, k += 4) {
        if (x + this.ox >= w.width || y + this.oy >= w.height) {
          a[k] = a[k + 1] = a[k + 2] = m[k] = m[k + 1] = m[k + 2] = m[k + 3] = 0;
          a[k + 3] = 255;
          continue;
        }
        const mat = w.mat[i];
        if (mat===WATER || mat===OIL || mat===MERCURY) this.hasReflectors=true;
        if (mat===CARBON_BLACK) this.carbon.add(k/4);
        const f = w.flags[i],
          lit = terrainAlbedo(w, i, x + this.ox, y + this.oy, style),
          meta = w.lightMetaRGBA[i];
        a[k] = lit;
        a[k + 1] = lit >>> 8;
        a[k + 2] = lit >>> 16;
        a[k + 3] = 255;
        this.paintMeta(k,w.mat[i],meta,w.temp[i]+w.tempFraction[i]);
        if (f & ELECTRIC) this.glow(k, 150, 200, 255);
        else if (f & BURNING) this.glow(k, 235, 102, 33);
        else if (w.mat[i] === AIR) m[k + 3] = 0; // authored skylights can glow without blocking rays
        if (m[k] > 6 || m[k + 1] > 6 || m[k + 2] > 6) this.include(x, y);
        if (m[k] > 167 && m[k] > m[k + 1] * 1.6 && m[k] > m[k + 2] * 2.8) this.hot = true;
      }
    this.rigids?.forEachPixel(this.rigidPixel);
    const p = this.pool;
    for (let n = 0; n < p.count; n++) {
      const i = p.active[n],
        x = Math.floor(p.x[i]) - this.ox,
        y = Math.floor(p.y[i]) - this.oy;
      if (x < 0 || x >= W || y < 0 || y >= H) continue;
      const k = (y * W + x) * 4;
      if (p.kind[i] === EMBER) {
        const l = Math.min(1, p.life[i] / 24);
        this.glow(k, Math.round(255 * l), Math.round(170 * l), Math.round(67 * l));
        if (l > 0.025) this.include(x, y);
      } else if (p.flags[i] & BURNING) {
        this.glow(k, 223, 111, 43);
        this.include(x, y);
      }
    }
  }
}
