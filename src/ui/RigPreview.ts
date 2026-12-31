import { t } from '../i18n/messages';
import * as M from '../core/materials';
import { observationCode, type PhysicalEventRing } from '../core/PhysicalObservations';
import { SimulationEngine } from '../core/SimulationEngine';
import { Wands } from '../gameplay/Wands';
import { readyRig, rigStats, type Rig } from '../gameplay/ModularWeapons';
import { DIG_HOLD_MS } from '../gameplay/WandSafety';
import { node } from './WandInspector';

const WIDTH = 128, HEIGHT = 48, MAX_TICKS = 84;
const BOX = 43, OIL = 66, WOOD = 78, IRON = 97;
const actors = [] as const;

function makeTrough() {
  const sim = new SimulationEngine(WIDTH, HEIGHT), w = sim.world;
  // Independent short sessions run the local stencil; never keep a spare worker alive.
  sim.airflow.stencil.dispose();
  function block(x: number, y: number, width: number, height: number, material: number) {
    for (let j = y; j < y + height; j++) for (let i = x; i < x + width; i++) w.set(i, j, material);
  }
  block(0, 44, WIDTH, 4, M.STONE);
  block(0, 34, BOX, 10, M.STONE);
  block(75, 34, WIDTH - 75, 10, M.STONE);
  block(BOX, 39, 75 - BOX, 5, M.WATER);
  block(OIL - 8, 37, 15, 2, M.OIL);
  block(WOOD, 21, 5, 13, M.WOOD);
  block(IRON, 9, 9, 25, M.IRON);
  block(114, 11, 14, 23, M.STONE);
  sim.dirty.curr.rect(0, 0, WIDTH - 1, HEIGHT - 1);
  return sim;
}

function aim(rig: Rig) {
  const metal = rig.CHASSIS === 'rail' || rig.CHASSIS === 'superrail' ||
    rig.FIELD_MOD === 'flux' || rig.FIELD_MOD === 'magnet';
  const drill = rig.CHASSIS === 'drill';
  const liquid = rig.FIELD_MOD === 'electrode' || rig.FIELD_MOD === 'galvanic' || rig.PAYLOAD === 'brine';
  const x = drill ? 116 : metal ? IRON : liquid ? 56 : rig.FIELD_MOD === 'igniter' ? OIL : WOOD;
  const y = drill ? 31 : metal ? 14 : liquid ? 40 : x === WOOD ? 27 : 38;
  const from = drill ? 108 : rig.CHASSIS === 'pulse' ? x - 23 : 17;
  const drop = rig.CHASSIS === 'mortar' ? .0465 * ((x - from) / 3.6) ** 2 : 0;
  return { from, top: drill ? 31 : 16, x, y: y - drop };
}

/** No host, no discovery observers, no shared ammo or RNG. Every test begins from the same wet target. */
export class RigPreview {
  readonly canvas = node('canvas');
  readonly measure = node('output');
  private readonly ctx: CanvasRenderingContext2D;
  private readonly image: ImageData;
  private readonly pixels: Uint32Array;
  private sim?: SimulationEngine;
  private wands = new Wands();
  private muzzle = aim({});
  private raf = 0;
  private peakFire = 0;
  private peakCharge = 0;
  private hydrogen = 0;
  private steam = 0;
  private explosions = 0;
  private flashes = 0;
  private aliquot = 0;
  private speed = 0;
  onTrial?: (rig: Rig) => void;
  private peakTemp = 0;
  private rig: Rig = {};
  private time = 0;
  private held = 0;
  private timer = 0;

  constructor(readonly button: HTMLButtonElement, private canBuild: () => boolean) {
    const c = this.canvas;
    c.id = 'rig-preview';
    c.width = WIDTH;
    c.height = HEIGHT;
    c.setAttribute('aria-label', t('独立物理试射槽：浅水、浮油、木靶和铁块'));
    this.measure.id = 'rig-measure';
    this.ctx = c.getContext('2d', { alpha: false })!;
    this.image = this.ctx.createImageData(WIDTH, HEIGHT);
    this.pixels = new Uint32Array(this.image.data.buffer);
    button.onclick = () => {
      if (!this.channel && this.canBuild()) this.fire();
    };
    button.onpointerdown = e => {
      if (!this.channel || e.button || !e.isPrimary) return;
      button.setPointerCapture(e.pointerId);
      this.startHold();
    };
    button.onkeydown = e => {
      if (this.channel && (e.key === ' ' || e.key === 'Enter') && !e.repeat) this.startHold();
    };
    button.onkeyup = e => { if (e.key === ' ' || e.key === 'Enter') this.endHold(); };
    button.onpointerup = () => this.endHold();
    button.onpointercancel = button.onlostpointercapture = button.onblur = () => this.cancelHold();
    this.measure.setAttribute('aria-live', 'off');
  }

  private get channel() { return this.rig.CHASSIS === 'drill'; }
  private startHold() {
    if (this.held || !this.canBuild() || this.button.disabled) return;
    this.held = performance.now();
    this.measure.textContent = t('预热中 · 按住 0.2 秒');
    this.timer = window.setTimeout(() => this.endHold(), DIG_HOLD_MS + 1);
  }
  private cancelHold() {
    clearTimeout(this.timer);
    this.held = 0;
  }
  private endHold() {
    const start = this.held;
    this.cancelHold();
    if (!start || !this.channel || !this.canBuild() || this.button.disabled) return;
    if (performance.now() - start >= DIG_HOLD_MS) this.fire();
    else this.measure.textContent = t('预热已取消 · 未切削');
  }

  stop() {
    this.cancelHold();
    cancelAnimationFrame(this.raf);
    this.sim?.airflow.stencil.dispose();
    this.sim = undefined;
    this.wands.reset();
  }

  set(rig: Rig, aliquot = 0) {
    this.stop();
    this.rig = Object.freeze({ ...rig });
    this.aliquot = aliquot;
    this.flashes = 0;
    this.muzzle = aim(rig);
    this.wands.startRigKit();
    this.wands.setRig(0, this.rig);
    this.wands.slots[0].oilReserve = 0;
    this.wands.slots[0].aliquot = this.aliquot;
    this.sim = makeTrough();
    this.button.disabled = !readyRig(rig) || !this.canBuild();
    this.button.textContent = this.channel ? t('按住试射') : t('试射');
    this.peakFire = this.peakCharge = this.hydrogen = this.steam = this.explosions = this.speed = this.peakTemp = 0;
    this.render(this.sim);
    this.measure.textContent = this.button.disabled ? t('装齐四个槽位后试射') : t('浅水 · 浮油 · 木靶 · 铁块');
  }
  private fire() {
    if (!this.sim || this.button.disabled || !this.canBuild()) return;
    this.set(this.rig, this.aliquot);
    this.time = performance.now();
    this.advance(this.time);
    if (this.wands.casts > 0) this.onTrial?.(this.rig);
  }

  private advance = (now: number) => {
    const sim = this.sim;
    if (!sim) return;
    const until = Math.min(MAX_TICKS, sim.ticks + 4, 1 + Math.floor((now - this.time) * .06));
    const { from, top, x, y } = this.muzzle;
    while (sim.ticks < until) {
      sim.step();
      this.wands.step(sim, from, top, x, y, sim.ticks === 1, actors, true);
      const w = sim.world;
      let fire = 0, steam = 0, charged = 0, gas = 0;
      for (let k = 0; k < w.size; k++) {
        if (w.mat[k] === M.FIRE || w.flags[k] & M.BURNING) fire++;
        if (w.mat[k] === M.STEAM) steam++;
        if (w.flags[k] & M.ELECTRIC) charged++;
        if (w.mat[k] === M.HYDROGEN) gas++;
        if (w.temp[k] > this.peakTemp) this.peakTemp = w.temp[k];
      }
      this.hydrogen = Math.max(this.hydrogen, gas, this.wands.lastField?.hydrogen ?? 0);
      this.steam = Math.max(this.steam, steam);
      this.peakCharge = Math.max(this.peakCharge, charged);
      this.peakFire = Math.max(this.peakFire, fire);
      this.explosions += sim.frameEvents.explosionCount;
      w.observations.forEach(this.readEvent);
      this.wands.visitTrails(this.readSpeed);
    }
    this.render(sim);
    if (sim.ticks < MAX_TICKS) this.raf = requestAnimationFrame(this.advance);
  };

  private readEvent = (q: PhysicalEventRing, k: number) => {
    if (q.kinds[k] === observationCode.afterIgnition && q.cause[k] === M.HYDROGEN) this.flashes++;
  };
  private readSpeed = (_x: number, _y: number, vx: number, vy: number) => {
    this.speed = Math.max(this.speed, Math.hypot(vx, vy));
  };
  private render(sim: SimulationEngine) {
    const c = this.ctx, w = sim.world, p = sim.particles;
    const { from, top } = this.muzzle;
    for (let i = 0; i < w.size; i++) {
      const m = w.mat[i], x = i % WIDTH, y = i >> 7;
      const shade = x % 12 === 0 || y % 12 === 0 ? 0xff302520 : 0xff201811;
      this.pixels[i] = m === M.AIR ? shade : w.flags[i] & M.ELECTRIC ? 0xfffff491
        : w.flags[i] & M.BURNING ? M.burningColor : m === M.OIL ? 0xff345e99 : w.colorRGBA[i];
    }
    for (let i = 0; i < p.count; i++) {
      const n = p.active[i], x = Math.floor(p.x[n]), y = Math.floor(p.y[n]);
      if (x >= 0 && x < WIDTH && y >= 0 && y < HEIGHT)
        this.pixels[y * WIDTH + x] = p.kind[n] === 2 ? M.burningColor : p.colorRGBA[n];
    }
    c.putImageData(this.image, 0, 0);
    c.fillStyle = '#655947';
    c.fillRect(from - 12, top - 2, 10, 5);
    c.fillStyle = readyRig(this.rig) ? rigStats(this.rig).color : '#7a8c9c';
    c.fillRect(from - 11, top - 2, 7, 1);
    c.fillRect(from - 2, top - 2, 2, 5);
    this.wands.forEachGlow(this.glow);
    const data = this.canvas.dataset;
    data.casts = String(this.wands.casts);
    data.ticks = String(sim.ticks);
    data.fire = String(this.peakFire);
    data.peakCharge = String(this.peakCharge);
    data.hydrogen = String(this.hydrogen);
    data.explosions = String(this.explosions);
    data.flashes = String(this.flashes);
    const readouts: string[] = [];
    if (this.flashes) readouts.push(t('氢闪燃 ') + this.flashes + t(' 格'));
    if (this.explosions) readouts.push(t('爆燃 ') + this.explosions + t(' 次'));
    if (this.hydrogen) readouts.push(t('产氢 ') + this.hydrogen + t(' 格'));
    if (this.peakCharge) readouts.push(t('带电 ') + this.peakCharge + t(' 格'));
    if (this.peakFire) readouts.push(t('燃烧 ') + this.peakFire + t(' 格'));
    if (this.steam) readouts.push(t('蒸汽 ') + this.steam + t(' 格'));
    if (this.speed) readouts.push(t('弹速 ') + this.speed.toFixed(1) + t(' 格/步'));
    if (this.peakTemp) readouts.push(t('峰温 ') + this.peakTemp + '°');
    this.measure.textContent = readouts.slice(0, 2).join(' · ') || t('发射中');
  }

  private glow = (x: number, y: number, r: number, g: number, b: number) => {
    this.ctx.fillStyle = 'rgb(' + r + ',' + g + ',' + b + ')';
    this.ctx.fillRect(x - 1, y - 1, 2, 2);
  };
}
