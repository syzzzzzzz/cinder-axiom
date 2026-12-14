import { emitDiscovery } from '../progression/DiscoverySignals';
import type { SimulationEngine } from '../core/SimulationEngine';
import * as M from '../core/materials';
import type { BiomeId } from './Biomes';
import type { Enemy } from './EnemyBody';
import type { SpellTarget } from './WandCatalog';
import type { LightField } from '../render/LightField';

export interface ChainPayload {
  id: number; anchorX: number; anchorY: number; chainLenPx: number;
  chainMat: 'METAL' | 'WOOD';
  payloadType: 'BRAZIER' | 'CRYO_JAR' | 'TAR_JAR' | 'BOULDER';
  state: 'HANGING' | 'FALLING' | 'SHATTERED';
  x: number; y: number; vy: number; radiusPx: number;
}
export interface PressurizedValve {
  id: number; x: number; y: number; dirX: -1 | 1;
  fluidType: 'STEAM' | 'OIL' | 'CRYO_GEL' | 'ACID';
  sprayTicks?: number; hp: number; maxHp: number; state: 'INTACT' | 'SPRAYING' | 'DEPLETED'; remainingSec: number;
}
export interface FragileVat {
  id: number; x: number; y: number; w: number; h: number; mixType: 'ETHER_OIL' | 'CRYO_WATER' | 'ACID_TAR';
  hp: number; intact: boolean;
}
export interface ContraptionMark {
  kind: string; x: number; y: number; dirX?: -1 | 1;
  payloadType?: ChainPayload['payloadType']; fluidType?: PressurizedValve['fluidType'];
  mixType?: FragileVat['mixType']; chainMat?: ChainPayload['chainMat'];
}
const pairs = { ETHER_OIL: [M.ETHER, M.OIL], CRYO_WATER: [M.CRYO_GEL, M.WATER], ACID_TAR: [M.ACID, M.STICKY_TAR] };
const payloads = ['BRAZIER', 'CRYO_JAR', 'TAR_JAR', 'BOULDER'] as const;
const swatches = ['#da934f', '#96edf2', '#777096', '#aaa296'];
const colors = { STEAM: '#d3f7ff', ACID: '#b3eb52', OIL: '#aa7838', CRYO_GEL: '#92ebff' };
const vatColors = { ETHER_OIL: '#ba88f2', CRYO_WATER: '#79dfff', ACID_TAR: '#9fb749' };
const solid = (m: number) => m !== M.AIR && (M.phase[m] === M.SOLID || M.phase[m] === M.POWDER);
export class Contraptions {
  readonly chains: ChainPayload[] = [];
  readonly valves: PressurizedValve[] = [];
  readonly vats: FragileVat[] = [];
  targets: SpellTarget[] = [];
  chainCuts = 0;
  chainKills = 0;
  private time = 0;
  private hit = new Map<number, Set<Enemy>>();
  constructor(private readonly sim: SimulationEngine, marks: readonly ContraptionMark[], biome: BiomeId = 'MINES') {
    for (const [id, m] of marks.entries()) {
      if (!Number.isSafeInteger(m.x) || !Number.isSafeInteger(m.y)) continue;
      const { x, y } = m, hash = (Math.imul(x, 137) ^ Math.imul(y, 211) ^ id) >>> 0;
      if (m.kind === 'C') {
        let anchor = y;
        while (anchor > 0 && y - anchor < 144 && !solid(this.cell(x, anchor - 1))) anchor--;
        const end = y + 8, r = 4;
        if (!solid(this.cell(x, anchor - 1)) || end - anchor < 4 ||
          !this.clear(x, anchor, 2, end - anchor) || !this.clear(x - r, end, r * 2 + 1, 2 * r + 1)) continue;
        const chainMat = m.chainMat ?? ((hash & 3) === 0 ? 'WOOD' : 'METAL');
        const c: ChainPayload = { id, anchorX: x, anchorY: anchor, chainLenPx: end - anchor,
          chainMat, payloadType: m.payloadType ?? payloads[hash % 4], state: 'HANGING',
          x, y: end + r, vy: 0, radiusPx: r };
        this.chains.push(c);
        for (let yy = anchor; yy < end; yy++) for (let dx = 0; dx < 2; dx++) this.write(x + dx, yy, M[chainMat]);
      } else if (m.kind === 'V' && this.clear(x - 4, y - 3, 9, 6)) {
        const fluid = biome === 'CORROSIVE' ? 'ACID' : biome === 'FROZEN_VAULT' ? 'CRYO_GEL' :
          biome === 'MINES' ? 'OIL' : 'STEAM';
        const v: PressurizedValve = { id, x, y, dirX: m.dirX ?? (hash & 1 ? 1 : -1), fluidType: m.fluidType ?? fluid,
          hp: 25, maxHp: 25, state: 'INTACT', remainingSec: 0 };
        this.valves.push(v);
      } else if (m.kind === 'K' && this.clear(x - 4, y - 5, 9, 11)) {
        const mix = biome === 'FROZEN_VAULT' ? 'CRYO_WATER' : biome === 'CORROSIVE' ? 'ACID_TAR' : 'ETHER_OIL';
        const v: FragileVat = { id, x, y, w: 9, h: 11, mixType: m.mixType ?? mix, hp: 20, intact: true };
        this.vats.push(v);
      }
    }
    this.bindTargets();
  }
  bindTargets() {
    const out: { id: number; add: () => void }[] = [];
    for (const v of this.valves) out.push({ id: v.id,
      add: () => this.addTarget(v.x - 4, v.y - 3, 9, 6, () => v.state !== 'INTACT', n => this.hurtValve(v, n)) });
    for (const v of this.vats) out.push({ id: v.id,
      add: () => this.addTarget(v.x - 4, v.y - 5, 9, 11, () => !v.intact, n => this.hurtVat(v, n)) });
    this.targets = [];
    for (const v of out.sort((a, b) => a.id - b.id)) v.add();
  }
  private cell(x: number, y: number) {
    const w = this.sim.world;
    return x >= 0 && y >= 0 && x < w.width && y < w.height ? w.mat[y * w.width + x] : -1;
  }
  private clear(x: number, y: number, width: number, height: number) {
    for (let yy = y; yy < y + height; yy++) for (let xx = x; xx < x + width; xx++)
      if (this.cell(xx, yy) !== M.AIR) return false;
    return true;
  }
  private write(x: number, y: number, m: number) {
    this.sim.world.set(x, y, m);
    this.sim.dirty.paint(x, y);
    this.sim.dirty.touch(x, y);
    this.sim.changed = true;
  }
  private launch(x: number, y: number, mat: number, vx: number, vy: number) {
    x = Math.floor(x); y = Math.floor(y);
    if (this.cell(x, y) !== M.AIR) return false;
    this.write(x, y, mat);
    this.sim.particles.lift(x + y * this.sim.world.width, vx, vy);
    return true;
  }
  private splash(x: number, y: number, radius: number, mats: readonly number[], n: number) {
    for (let i = 0; i < n; i++) {
      const a = i * 2.399963 + this.time * 0.07, r = Math.sqrt((i + 0.5) / n) * radius;
      const dx = Math.cos(a), dy = Math.sin(a);
      this.launch(x + dx * r, y + dy * r, mats[i % mats.length], dx * (1 + r * 0.13), dy * 1.8 - 0.6);
    }
  }
  private addTarget(x: number, y: number, width: number, height: number,
    dead: () => boolean, hurt: (n: number) => void) {
    this.targets.push({ x, y, width, height, wet: 0, get dead() { return dead(); }, hurt });
  }
  private hurtValve(v: PressurizedValve, n: number) {
    if (v.state !== 'INTACT' || !Number.isFinite(n) || n <= 0) return;
    v.hp = Math.max(0, v.hp - n);
    if (!v.hp) { v.state = 'SPRAYING'; v.remainingSec = 4.5; }
  }
  private hurtVat(v: FragileVat, n: number) {
    if (!v.intact || !Number.isFinite(n) || n <= 0) return;
    v.hp = Math.max(0, v.hp - n);
    if (!v.hp) { v.intact = false; this.splash(v.x, v.y, 18, pairs[v.mixType], 120); }
  }
  damageAt(x: number, y: number, radius: number, amount: number) {
    const nearby = (v: {x: number; y: number}) => Math.hypot(v.x - x, v.y - y) <= radius;
    for (const v of this.valves) if (nearby(v)) this.hurtValve(v, amount);
    for (const v of this.vats) if (nearby(v)) this.hurtVat(v, amount);
  }
  private acid(x: number, y: number, r: number) {
    for (let yy = y - r; yy <= y + r; yy += 2) for (let xx = x - r; xx <= x + r; xx += 2)
      if (this.cell(xx, yy) === M.ACID) return true;
    return false;
  }
  private tether(c: ChainPayload) {
    const x = c.anchorX, y = c.anchorY, mat = M[c.chainMat];
    if (!solid(this.cell(x, y - 1))) { this.dropLinks(c, y); return false; }
    for (let yy = y; yy < y + c.chainLenPx; yy++) {
      for (let dx = 0; dx < 2; dx++) {
        if (this.cell(x + dx, yy) !== mat) continue;
        const i = yy * this.sim.world.width + x + dx;
        const etched = this.time % 8 === 0 && this.cell(x + (dx ? 2 : -1), yy) === M.ACID;
        if (etched || this.sim.world.temp[i] > (mat === M.WOOD ? 490 : 900)) this.write(x + dx, yy, M.AIR);
      }
      if (this.cell(x, yy) !== mat && this.cell(x + 1, yy) !== mat) {
        this.dropLinks(c, yy + 1);
        return false;
      }
    }
    return true;
  }
  private dropLinks(c: ChainPayload, from: number) {
    const w = this.sim.world;
    for (let y = from; y < c.anchorY + c.chainLenPx; y++) for (let dx = 0; dx < 2; dx++) {
      const x = c.anchorX + dx;
      if (this.cell(x, y) === M[c.chainMat]) this.sim.particles.lift(y * w.width + x, dx ? 0.55 : -0.55, 0.1);
    }
  }
  private shatter(c: ChainPayload) {
    c.state = 'SHATTERED';
    this.hit.delete(c.id);
    const m = c.payloadType === 'BRAZIER' ? M.FIRE : c.payloadType === 'CRYO_JAR' ? M.CRYO_GEL :
      c.payloadType === 'TAR_JAR' ? M.STICKY_TAR : M.ROCK;
    this.splash(c.x, c.y, 13, [m], 96);
    if (m === M.ROCK) this.sim.airflow.impulse(c.x, c.y, 17, 1.7);
  }
  step(enemies: readonly Enemy[]) {
    this.time++;
    for (const c of this.chains) {
      if (c.state === 'SHATTERED') continue;
      if (c.state === 'HANGING') {
        if (this.tether(c)) continue;
        c.state = 'FALLING'; this.chainCuts++; this.hit.set(c.id, new Set());
        continue;
      }
      c.vy += 420 / 60;
      const end = c.y + c.vy / 60, steps = Math.max(1, Math.ceil(end - c.y));
      for (let i = 0; i < steps; i++) {
        const y = c.y + c.vy / (60 * steps), foot = Math.floor(y + c.radiusPx);
        if (foot >= this.sim.world.height || [-2, 0, 2].some(dx => solid(this.cell(c.x + dx, foot)))) {
          this.shatter(c); break;
        }
        c.y = y;
        for (const e of enemies) {
          if (e.dead || this.hit.get(c.id)?.has(e) || e.x + e.width <= c.x - c.radiusPx ||
            e.x >= c.x + c.radiusPx || e.y + e.height <= y - c.radiusPx || e.y >= y + c.radiusPx) continue;
          this.hit.get(c.id)?.add(e);
          const hp=e.hp;
          e.hurt(45 + Math.round(c.vy * 0.25), '环境断链');
          if(e.hp<hp) emitDiscovery(this.sim.world,'D02',c.x,c.y);
          if (e.dead && e.fatalSource === '环境断链') this.chainKills++;
        }
      }
    }
    for (const v of this.vats) if (v.intact && this.time % 5 === 0 && this.acid(v.x, v.y, 5)) this.hurtVat(v, 3);
    for (const v of this.valves) {
      if (v.state === 'INTACT' && this.time % 5 === 0 && this.acid(v.x, v.y, 4)) this.hurtValve(v, 3);
      if (v.state !== 'SPRAYING') continue;
      let emitted = false, forced = false;
      const boost = 1 + 0.18 * ((this.sim.world.depthGradient?.pressure[v.y | 0] ?? 1) - 1);
      for (let i = 0; i < 3 + (this.time & 1); i++)
        if (this.launch(v.x+5*v.dirX,v.y-2+i,M[v.fluidType],v.dirX*boost*(2.1+i*0.2),(i-1)*0.2)) emitted = true;
      for (let d = 4; d <= 16; d += 4) {
        const xx = v.x + v.dirX * d;
        if (solid(this.cell(xx, v.y))) break;
        this.sim.airflow.wake(xx, v.y, v.dirX * 4.5 * boost, 0);
        if (this.sim.airflow.velocityX(xx,v.y)*v.dirX >= 2) forced = true;
      }
      v.sprayTicks = emitted && forced ? (v.sprayTicks ?? 0)+1 : 0;
      if (v.sprayTicks === 180) emitDiscovery(this.sim.world,'F10',v.x,v.y);
      const ticks = Math.round(v.remainingSec * 60) - 1;
      v.remainingSec = ticks / 60;
      if (ticks <= 0) v.state = 'DEPLETED';
    }
  }
  light(f: LightField) {
    for (const c of this.chains) if (c.payloadType === 'BRAZIER' && c.state !== 'SHATTERED')
      f.emit(c.x, Math.floor(c.y) - 2, 219, 105, 35);
  }
  draw(c: CanvasRenderingContext2D) {
    for (const p of this.chains) {
      if (p.state === 'SHATTERED') continue;
      const x = p.x, y = Math.floor(p.y);
      // Terrain draws the actual severable tether; never draw a cosmetic chain across a missing pixel.
      c.fillStyle = '#323542'; c.fillRect(x - 3, y - 4, 7, 9); c.fillRect(x - 4, y - 2, 9, 5);
      c.fillStyle = swatches[payloads.indexOf(p.payloadType)]; c.fillRect(x - 2, y - 3, 5, 5);
      c.fillStyle = p.payloadType === 'BRAZIER' ? '#ffc26b' : '#bad7dc'; c.fillRect(x - 2, y - 3, 2, 2);
    }
    for (const v of this.valves) {
      c.fillStyle = '#493c41'; c.fillRect(v.x - 4, v.y - 2, 9, 5);
      c.fillStyle = v.state === 'DEPLETED' ? '#71645c' : colors[v.fluidType];
      c.fillRect(v.x - 2, v.y - 3, 4, 4); c.fillRect(v.x + 3 * v.dirX, v.y, 2, 1);
    }
    for (const v of this.vats) if (v.intact) {
      c.fillStyle = '#8d969f'; c.fillRect(v.x - 2, v.y - 5, 5, 2); c.fillRect(v.x - 4, v.y - 3, 9, 8);
      c.fillStyle = vatColors[v.mixType]; c.fillRect(v.x - 3, v.y, 7, 4);
      c.fillStyle = '#dee1cc'; c.fillRect(v.x - 2, v.y - 2, 1, 3);
    }
  }
}
