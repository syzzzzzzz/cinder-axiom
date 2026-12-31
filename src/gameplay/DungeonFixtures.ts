import { AIR, FIRE, OIL, W, H } from '../core/materials';
import type { SimulationEngine } from '../core/SimulationEngine';
import type { GridWorld } from '../core/GridWorld';
import type { LightField } from '../render/LightField';
import type { DungeonFixture } from './DungeonDecor';
import { FIXTURE_STYLES } from './BiomeFixtureStyles';
const profile=(f:DungeonFixture)=>FIXTURE_STYLES[f.biome??'MINES'];

/** Emits actual combustion cells only inside the physics halo. Mounts are checked
 * even off screen so removing one also permanently removes its light source. */
export class DungeonFixtures {
  private readonly broken: Uint8Array;
  constructor(
    private readonly world: GridWorld,
    readonly mounts: readonly DungeonFixture[],
  ) {
    this.broken = new Uint8Array(mounts.length);
  }
  private lit(i: number) {
    const f = this.mounts[i],
      w = this.world;
    if (this.broken[i] || w.mat[f.anchorY * w.width + f.anchorX] !== f.material) {
      this.broken[i] = 1;
      return false;
    }
    const m = w.mat[f.y * w.width + f.x];
    return m === AIR || profile(f).coals && (m === FIRE || m === OIL);
  }
  step(sim: SimulationEngine, ox: number, oy: number, dark = false) {
    if (sim.world !== this.world) return;
    for (let i = 0; i < this.mounts.length; i++) {
      const f = this.mounts[i],
        lit = this.lit(i);
      if (dark || !lit || f.kind==='waylight' || f.kind==='canopy' || !profile(f).coals ||
          f.x < ox - 180 || f.x > ox + W + 180 || f.y < oy - 340 || f.y > oy + H + 180)
        continue;
      const period = 39 + (i % 13);
      if ((sim.ticks + f.phase + i * 7) % period !== 0) continue;
      const m = this.world.mat[f.y * this.world.width + f.x];
      if (m === AIR || m === OIL) sim.brush(f.x, f.y, 0, FIRE, true);
    }
  }
  light(field: LightField, tick: number, dark = false) {
    if (dark) return;
    for (let i = 0; i < this.mounts.length; i++) {
      if (!this.lit(i)) continue;
      const f = this.mounts[i],
        wave = Math.sin(tick * 0.17 + i * 1.71) * 0.53 + Math.sin(tick * 0.37 + i * 0.57) * 0.47;
      if (f.kind === 'waylight') {
        if(f.branch)field.point(f.x+.5,f.y-1,55,155+6*wave,184,34);
        else field.point(f.x+.5,f.y-1,240+9*wave,144+6*wave,46,f.altar?68:44);
        continue;
      }
      const style=profile(f), [r,g,b]=style.tint;
      const canopy=f.kind==='canopy',strength=canopy?.71+wave*.019:1+wave*(style.coals?.032:.014);
      const radius=(canopy?92:f.kind==='brazier'?71:64)+2*wave;
      field.point(f.x+.5,f.y-.5,Math.min(255,r*strength),Math.min(255,g*strength),Math.min(255,b*strength),radius);
    }
  }
  draw(c: CanvasRenderingContext2D, tick: number, ox: number, oy: number, dark = false) {
    if (dark) return;
    for (let i = 0; i < this.mounts.length; i++) {
      const f=this.mounts[i],{x,y,kind}=f;
      if (x < ox - 4 || x > ox + W + 4 || y < oy - 4 || y > oy + H + 4 || !this.lit(i)) continue;
      if (kind === 'waylight') {
        c.fillStyle=f.branch?'#204954':'#6b4425';c.fillRect(x-3,y-5,7,7);
        c.fillStyle=f.branch?'#43b9ce':'#ffa12f';c.fillRect(x-2,y-4,5,5);
        c.fillStyle=f.branch?'#c2ffed':'#fff0a8';c.fillRect(x-1,y-3,3,3);
        if (f.altar) for (const sign of [-1, 1]) c.fillRect(x+sign*9, y-3, 1, 3);
        continue;
      }
      const style=profile(f);
      if(style.silhouette!=='flame'){
        c.fillStyle=style.shade;
        if(style.silhouette==='tube'){
          c.fillRect(x-4,y-4,8,4);
          c.fillStyle=style.glow;c.fillRect(x-3,y-3,6,2);
          c.fillStyle=style.core;c.fillRect(x-2,y-3,4,1);
        }else{
          c.fillRect(x-2,y-4,5,5);
          c.fillStyle=style.glow;c.fillRect(x-1,y-4,3,5);
          c.fillStyle=style.core;c.fillRect(x,y-5,1,5);
          if(style.silhouette==='bulb')c.fillRect(x-1,y-3,3,1);
        }
        continue;
      }
      const yTip = y - 1 - ((tick / 7 + i) % 3 | 0),
        s = (tick / 9 + i) % 2 | 0;
      c.fillStyle = style.shade;
      c.fillRect(x - 2, y - 1, 5, 2);
      c.fillRect(x + s - 1, yTip, 2, y - yTip + 1);
      c.fillStyle = style.glow;
      c.fillRect(x - 1, y - 1, 3, 2);
      c.fillRect(x + s, yTip + 1, 1, y - yTip);
      c.fillStyle = style.core;
      c.fillRect(x, y - 1, 1, 2);
      if (kind === 'brazier') {
        c.fillStyle = style.shade;
        c.fillRect(x - 2, y, 1, 1);
        c.fillRect(x + 2, y, 1, 1);
      }
    }
  }
}
