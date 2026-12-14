import type { GameSession } from '../game/GameSession';
import type { GridWorld } from '../core/GridWorld';
import { FIRE } from '../core/materials';
import { WindTunnelOverlay } from './WindTunnelOverlay';
import {
  WIND_TUNNEL, standardFixtures, installFixture, type Fixture, type TestSection,
  type WindTool, type WindPower, type WindThermal,
} from './WindTunnelShowcase';
import './wind-tunnel.css';

const NAMES = { blower: '定向鼓风机', suction: '负压抽风机', rake: '烟线示踪排管' };
const SLOT_LIMIT = 16;
const form = `
<summary>风洞仪器台 <small>FLOW BENCH</small></summary>
<div class="wind-row" id="windTestControls">
<label>更换试件并重置流场 <select id="windSection">
<option value="cylinder">圆柱</option><option value="wing">倾斜翼型</option><option value="venturi">文丘里缩口</option>
</select></label>
<button type="button" id="windPowerSwitch" aria-pressed="true">关闭风源</button>
<button type="button" id="windIgnite">点燃燃烧皿</button></div>
<div class="wind-row">
<label>器具位 <select id="windSlot"></select></label>
<label>器具 <select id="windKind"><option value="blower">定向鼓风机</option>
<option value="suction">负压抽风机</option><option value="rake">烟线示踪排管</option></select></label>
<label>风力 <select id="windPower"><option value="1">微风</option><option value="2" selected>强风</option>
<option value="3">飓风</option></select></label>
<label>温度 <select id="windTemp"><option value="ambient">常温</option><option value="hot">热风</option>
<option value="cold">冷风</option></select></label>
<label>朝向 ° <input type="number" id="windAngle" min="-180" max="180" step="1" value="0"></label>
<button type="button" id="windPlace" aria-pressed="false">放置 / 拖拽定角</button>
<button type="button" id="windRemove" disabled>移除</button></div>
<div class="wind-row">
<label><input id="windArrows" type="checkbox"> 风速矢量</label>
<label><input id="windPressure" type="checkbox"> 静压云图 <span class="wind-legend">冷低 · 暖高</span></label>
<output id="windReadout"></output></div>
<p id="windHelp" aria-live="polite">选择器具位可修改已有机器。放置时按下定位置、拖动定朝向；点按使用输入角度。</p>`;

export class WindTunnelPanel {
  private readonly deck = document.createElement('details');
  private readonly overlay: WindTunnelOverlay;
  private readonly fixtures: (Fixture | undefined)[] = new Array(SLOT_LIMIT);
  private readonly slot: HTMLSelectElement;
  private readonly kind: HTMLSelectElement;
  private readonly power: HTMLSelectElement;
  private readonly temp: HTMLSelectElement;
  private readonly angle: HTMLInputElement;
  private readonly arrows: HTMLInputElement;
  private readonly pressure: HTMLInputElement;
  private readonly section: HTMLSelectElement;
  private readonly testControls: HTMLElement;
  private readonly place: HTMLButtonElement;
  private readonly master: HTMLButtonElement;
  private readonly status: HTMLElement;
  private readonly readout: HTMLElement;
  private readonly surface: HTMLCanvasElement;
  private world?: GridWorld;
  private armed = false;
  private drag = -1;
  private draft: Fixture | null = null;
  private powered = true;
  private stale = true;
  private previousTick = -1;
  private previousText = -1000;
  private visible = false;
  onSection?: (section: TestSection) => void;
  constructor(private readonly session: GameSession, surface: HTMLCanvasElement) {
    this.surface = surface;
    const stage = document.getElementById('stage')!;
    this.deck.hidden = true; this.deck.id = 'windDeck'; this.deck.innerHTML = form;
    stage.before(this.deck); this.overlay = new WindTunnelOverlay(stage);
    const q = <T extends HTMLElement>(id: string) => this.deck.querySelector<T>('#' + id)!;
    this.testControls = q('windTestControls');
    this.slot = q('windSlot'); this.kind = q('windKind'); this.power = q('windPower');
    this.temp = q('windTemp'); this.angle = q('windAngle'); this.section = q('windSection');
    this.place = q('windPlace'); this.master = q('windPowerSwitch'); this.status = q('windHelp');
    this.arrows = q('windArrows'); this.pressure = q('windPressure'); this.readout = q('windReadout');
    this.slot.onchange = () => this.selectSlot();
    this.power.onchange = this.temp.onchange = this.angle.onchange = this.kind.onchange = () => this.modify();
    this.section.onchange = () => this.onSection?.(this.section.value as TestSection);
    this.place.onclick = () => this.setArmed(!this.armed);
    this.arrows.onchange = this.pressure.onchange = () => { this.stale = true; };
    this.master.onclick = () => { this.powered = !this.powered; this.applyAll(); };
    q('windIgnite').onclick = () => {
      this.session.sim.brush(347, 169, 2, FIRE);
      this.status.textContent = '已点燃燃烧皿。运行实验或单步观察烟焰偏转。';
    };
    q('windRemove').onclick = () => {
      const i = Number(this.slot.value);
      if (i < 0) return;
      this.session.sim.airflow.devices.remove(i); this.fixtures[i] = undefined;
      this.refreshSlots(-1); this.setArmed(false); this.stale = true;
    };
    stage.addEventListener('lab-probe-armed', () => this.setArmed(false));
    stage.addEventListener('lab-brush-armed', () => this.setArmed(false));
    this.bindPointer();
  }
  /** Called immediately after seeding a new showcase world, even before the first frame or fixed tick. */
  start(section: TestSection, preserve: boolean) {
    this.world = this.session.sim.world;
    if (!preserve) {
      this.fixtures.fill(undefined);
      standardFixtures().forEach((f, i) => { this.fixtures[i] = f; });
      this.powered = true; this.arrows.checked = this.pressure.checked = false;
      this.deck.open = true;
    }
    this.section.value = section;
    this.setArmed(false); this.applyAll(); this.refreshSlots(-1);
  }
  private applyAll() {
    const { sim } = this.session;
    sim.airflow.devices.clear();
    if (this.powered) this.fixtures.forEach((f, i) => { if (f) installFixture(sim, i, f); });
    this.master.textContent = this.powered ? '关闭风源' : '开启风源';
    this.master.setAttribute('aria-pressed', String(this.powered)); this.stale = true;
  }
  private refreshSlots(selected: number) {
    this.slot.replaceChildren(new Option('新器具', '-1'));
    this.fixtures.forEach((f, i) => { if (f) this.slot.add(new Option((i + 1) + ' · ' + NAMES[f.kind], String(i))); });
    this.slot.value = String(selected); this.selectSlot();
  }
  private selectSlot() {
    const f = this.fixtures[Number(this.slot.value)];
    this.deck.querySelector<HTMLButtonElement>('#windRemove')!.disabled = !f;
    if (f) {
      this.kind.value = f.kind; this.temp.value = f.thermal; this.power.value = String(f.power);
      this.angle.value = String(Math.round(f.angle * 180 / Math.PI));
    }
    this.stale = true;
  }
  private values(x: number, y: number): Fixture {
    return {
      x, y, kind: this.kind.value as WindTool, power: Number(this.power.value) as WindPower,
      thermal: this.temp.value as WindThermal,
      angle: Math.min(180, Math.max(-180, this.angle.valueAsNumber || 0)) * Math.PI / 180,
    };
  }
  private modify() {
    const i = Number(this.slot.value), prev = this.fixtures[i];
    if (!prev) return;
    const f = this.values(prev.x, prev.y);
    this.fixtures[i] = f; if (this.powered) installFixture(this.session.sim, i, f);
    this.refreshSlots(i);
  }
  private setArmed(yes: boolean) {
    this.armed = yes; this.draft = null; this.drag = -1; this.stale = true;
    if (yes) this.surface.closest('#stage')?.dispatchEvent(new Event('wind-device-armed'));
    this.place.setAttribute('aria-pressed', String(yes));
    this.surface.classList.toggle('wind-armed', yes);
    this.status.textContent = yes ? '在画布按下选择喷口位置，拖动定义出口朝向（吸口指向来流）。' :
      '选择器具位可修改风力、温度与朝向；未选放置时，画笔和探针照常可用。';
  }
  private bindPointer() {
    const canvas = this.surface, point = (e: PointerEvent) => {
      const b = canvas.getBoundingClientRect(), w = this.session.viewport;
      return {
        x: w.x + Math.max(0, Math.min(w.width - 1, Math.floor((e.clientX - b.left) * w.width / b.width))),
        y: w.y + Math.max(0, Math.min(w.height - 1, Math.floor((e.clientY - b.top) * w.height / b.height))),
      };
    };
    const take = (e: PointerEvent) => { e.preventDefault(); e.stopImmediatePropagation(); };
    canvas.addEventListener('pointerdown', e => {
      if (!this.armed || !this.visible || this.session.pausedByMenu || this.session.benchmarkActive ||
        e.button !== 0 || this.drag !== -1) return;
      take(e); const p = point(e);
      this.draft = this.values(p.x, p.y); this.drag = e.pointerId;
      canvas.setPointerCapture(e.pointerId); this.stale = true;
    }, true);
    canvas.addEventListener('pointermove', e => {
      if (e.pointerId !== this.drag || !this.draft) return;
      take(e); const p = point(e), dx = p.x - this.draft.x, dy = p.y - this.draft.y;
      if (dx * dx + dy * dy > 4) this.draft.angle = Math.atan2(dy, dx);
      this.stale = true;
    }, true);
    canvas.addEventListener('pointerup', e => {
      if (e.pointerId !== this.drag || !this.draft) return;
      take(e);
      const p = point(e), f = this.draft, dx = p.x - f.x, dy = p.y - f.y;
      if (dx * dx + dy * dy > 4) f.angle = Math.atan2(dy, dx);
      let i = Number(this.slot.value);
      if (i < 0) i = this.fixtures.findIndex(existing => !existing);
      this.setArmed(false);
      if (i < 0) { this.status.textContent = '16 个器具位均已使用。请选择并移动或移除其中一个。'; return; }
      this.fixtures[i] = f;
      if (this.powered) installFixture(this.session.sim, i, f);
      this.refreshSlots(i); this.status.textContent = NAMES[f.kind] + '位于 (' + f.x + ', ' + f.y + ')。';
    }, true);
    for (const event of ['pointercancel', 'lostpointercapture']) canvas.addEventListener(event, () => {
      if (this.drag >= 0) this.setArmed(false);
    }, true);
  }
  render(now: number) {
    const s = this.session, visible = s.mode === 'SANDBOX' && !s.isWizard();
    if (!visible && !this.visible) return;
    if (visible !== this.visible || (visible && this.world !== s.sim.world)) {
      this.visible = visible; this.deck.hidden = !visible;
      this.setArmed(false);
      if (!visible) { this.overlay.canvas.hidden = true; return; }
      if (this.world !== s.sim.world) {
        this.world = s.sim.world; this.fixtures.fill(undefined);
        this.arrows.checked = this.pressure.checked = this.deck.open = false;
        this.powered = true; this.refreshSlots(-1);
      }
    }
    const tunnel = s.showcaseId === WIND_TUNNEL;
    if (this.testControls.hidden === tunnel) this.testControls.hidden = !tunnel;
    const needed = !!(tunnel || this.armed || this.slot.length > 1 || this.arrows.checked || this.pressure.checked);
    if (this.overlay.canvas.hidden === needed) this.overlay.canvas.hidden = !needed;
    if (!needed) return;
    if (this.overlay.viewChanged(s.viewport) || this.stale || this.previousTick !== s.sim.ticks) {
      this.overlay.draw(s.sim, this.fixtures, Number(this.slot.value), this.arrows.checked,
        this.pressure.checked, this.draft, s.viewport);
      this.previousTick = s.sim.ticks; this.stale = false;
    }
    if (this.deck.open && now - this.previousText >= 250) {
      this.previousText = now;
      const f = s.sim.airflow, p = this.fixtures[Number(this.slot.value)];
      const x = p?.x ?? 280, y = p?.y ?? 132, speed = Math.hypot(f.velocityX(x,y),f.velocityY(x,y));
      this.readout.textContent = '('+x+', '+y+')　'+speed.toFixed(2)+' px/tick　静压 '+f.staticPressureAt(x,y).toFixed(2)
        +'（相对量）　示踪点 '+f.tracers.active;
    }
  }
}
