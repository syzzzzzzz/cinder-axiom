import type { GameSession } from '../game/GameSession';
import { electromagneticFor, type ElectromagneticCoupling } from '../physics/ElectromagneticCoupling';
import { faradaicFor } from '../physics/FaradaicChemistry';
import { BOILER, DRIVE_PERIOD, INDUCTION_LAB, ELECTROCHEMISTRY_LAB, setPumpDrive } from './PresetsElectromagnetic';

const legend: Record<string, string> = {
  off: '原始画面',
  v: '电势 V · 蓝低橙高，按当前范围映射',
  j: '总电流 J · 箭头指方向，亮度示强度',
  b: '平面磁感线 · 紫色越亮，场越强',
  bz: '垂直磁场 · 紫负 / 金正',
};

/** Paint only world samples. No layer writes, no GPU readback, no captured pointer events. */
export class ElectromagneticOverlay {
  private readonly pane = document.createElement('div');
  private readonly canvas = document.createElement('canvas');
  private readonly ctx = this.canvas.getContext('2d');
  private readonly select: HTMLSelectElement;
  private readonly drive: HTMLInputElement;
  private readonly dc: HTMLButtonElement;
  private readonly status: HTMLOutputElement;
  private lastTick = -1;
  private lastPaint = -Infinity;

  constructor(private readonly session: GameSession) {
    this.pane.hidden = this.canvas.hidden = true;
    this.pane.id = 'emControls';
    this.pane.innerHTML = `
      <label>电磁视图 <select id="emView">
        <option value="off">关闭</option><option value="v">电势 V</option><option value="j">电流 J</option>
        <option value="b">平面磁感线</option><option value="bz">垂直场 Bz</option>
      </select></label>
      <span id="emDriveGroup"><button type="button" id="emDriveType">交变磁源</button>
        <label>液槽电驱 <input type="range" id="emDrive" min="-36" max="36" step="6" value="36"></label>
        <output id="emDriveValue" for="emDrive">36</output></span>
      <span id="emLegend"></span><output id="emReading" aria-live="off"></output>`;
    const stage = document.getElementById('stage')!;
    stage.before(this.pane);
    this.canvas.id = 'emOverlay';
    this.canvas.width = 960;
    this.canvas.height = 540;
    this.canvas.setAttribute('aria-hidden', 'true');
    document.getElementById('particles')!.before(this.canvas);
    this.select = this.pane.querySelector('select')!;
    this.drive = this.pane.querySelector('input')!;
    this.dc = this.pane.querySelector('button')!;
    this.status = this.pane.querySelector('#emReading')!;
    this.select.onchange = () => {
      this.lastTick = -1;
      this.pane.querySelector('#emLegend')!.textContent = legend[this.select.value];
      this.render(performance.now());
    };
    this.drive.oninput = () => {
      setPumpDrive(session.sim.world, this.drive.valueAsNumber);
      this.pane.querySelector('#emDriveValue')!.textContent = this.drive.value;
    };
    this.dc.onclick = () => {
      const m = electromagneticFor(session.sim.world)?.magnetic;
      if (!m) return;
      m.coilPeriod = m.coilPeriod ? 0 : DRIVE_PERIOD;
      this.syncDrive(m.coilPeriod);
    };
  }

  private syncDrive(period: number) {
    this.dc.textContent = period ? '切为恒定磁源' : '切为交变磁源';
    this.dc.title = period ? '当前：交变' : '当前：恒定';
  }

  reset() {
    const id = this.session.showcaseId;
    this.pane.hidden = this.session.mode !== 'SANDBOX' || id !== INDUCTION_LAB && id !== ELECTROCHEMISTRY_LAB;
    this.canvas.hidden = true;
    this.select.value = 'off';
    this.drive.value = '36';
    this.pane.querySelector('#emDriveValue')!.textContent = this.drive.value;
    this.pane.querySelector<HTMLElement>('#emDriveGroup')!.hidden = id !== INDUCTION_LAB;
    this.pane.querySelector('#emLegend')!.textContent = legend.off;
    this.status.textContent = '';
    this.syncDrive(DRIVE_PERIOD);
    this.lastTick = -1;
  }

  render(now: number) {
    if (this.pane.hidden) return;
    const s = this.session, em = electromagneticFor(s.sim.world);
    if (s.mode !== 'SANDBOX' || !em) {
      this.pane.hidden = this.canvas.hidden = true;
      return;
    }
    const tick = s.sim.ticks;
    if (tick === this.lastTick || (!s.paused && this.lastTick >= 0 && now - this.lastPaint < 80)) return;
    this.lastTick = tick;
    this.lastPaint = now;
    const chemistry = faradaicFor(s.sim.world);
    if (chemistry) {
      const j = em.currentX(400, 149);
      this.status.textContent =
        '产氢 ' + chemistry.hydrogenParcels + ' 格 · 原电池 Jx ' + j.toFixed(4) + '（模拟值）';
    } else {
      const f = em.magnetic.flux(BOILER), w = s.sim.world;
      this.status.textContent =
        '铁盘 ' + w.temp[147 * w.width + 96] + '°C · Φ ' + f.flux.toFixed(1) + '（模拟值）';
    }
    const c = this.ctx, mode = this.select.value;
    this.canvas.hidden = !c || mode === 'off';
    if (!c || mode === 'off') return;
    c.setTransform(2, 0, 0, 2, 0, 0);
    c.clearRect(0, 0, 480, 270);
    c.save();
    if (mode === 'j') arrows(c, em);
    else if (mode === 'v') potential(c, em);
    else magnetic(c, em, mode === 'bz');
    c.restore();
  }
}

function potential(c: CanvasRenderingContext2D, em: ElectromagneticCoupling) {
  const e = em.electric;
  let lo = 0, hi = 0;
  for (let y = 0; y < 270; y++) for (let x = 0; x < 480; x++) {
    const v = e.voltageAt(x, y);
    lo = Math.min(v, lo);
    hi = Math.max(v, hi);
  }
  if (hi === lo) return;
  c.globalAlpha = .85;
  for (let y = 0; y < 270; y++) for (let x = 0; x < 480; x++) {
    const v = e.voltageAt(x, y);
    if (!v && !e.currentX(x, y) && !e.currentY(x, y) && !e.currentX(x - 1, y) && !e.currentY(x, y - 1)) continue;
    c.fillStyle = palette[Math.round(63 * (v - lo) / (hi - lo))];
    c.fillRect(x, y, 1, 1);
  }
}
const palette = Array.from({ length: 64 }, (_, i) => 'hsl(' + (210 - 187 * i / 63) + ' 95% 63%)');

function arrows(c: CanvasRenderingContext2D, em: ElectromagneticCoupling) {
  c.lineWidth = .9;
  c.strokeStyle = '#9affed';
  // Strongest measured vector per 9×9 bin; a one-pixel wire must survive downsampling.
  for (let y = 0; y < 270; y += 9) for (let x = 0; x < 480; x += 9) {
    let vx = 0, vy = 0, mag = 0, px = 0, py = 0;
    for (let j = y; j < y + 9; j++) for (let i = x; i < Math.min(480, x + 9); i++) {
      const u = em.currentX(i, j) + em.eddyX(i, j), v = em.currentY(i, j) + em.eddyY(i, j);
      const m = u * u + v * v;
      if (m > mag) { mag = m; vx = u; vy = v; px = i; py = j; }
    }
    if (mag < 1e-14) continue;
    const len = Math.sqrt(mag), dx = vx / len, dy = vy / len;
    c.globalAlpha = .55 + .45 * len / (.05 + len);
    c.beginPath();
    c.moveTo(px - 3 * dx, py - 3 * dy);
    c.lineTo(px + 3 * dx, py + 3 * dy);
    c.lineTo(px + dx + 2 * dy, py + dy - 2 * dx);
    c.moveTo(px + 3 * dx, py + 3 * dy);
    c.lineTo(px + dx - 2 * dy, py + dy + 2 * dx);
    c.stroke();
  }
}

function magnetic(c: CanvasRenderingContext2D, em: ElectromagneticCoupling, vertical: boolean) {
  const b = em.magnetic;
  for (let y = 0; y < 270; y += 4) for (let x = 0; x < 480; x += 4) {
    const value = vertical ? b.magneticZ(x, y) : Math.hypot(b.magneticX(x, y), b.magneticY(x, y));
    const magnitude = Math.abs(value);
    if (magnitude < .001) continue;
    c.fillStyle = !vertical ? '#9677ff' : value < 0 ? '#9c6cff' : '#ffb64b';
    c.globalAlpha = magnitude / ((vertical ? 28 : 5) + magnitude) * .53;
    c.fillRect(x, y, 4, 4);
  }
  if (vertical) return;
  c.globalAlpha = .76;
  c.strokeStyle = '#d6f8ff';
  c.lineWidth = .6;
  c.beginPath();
  for (let y = 6; y < 270; y += 16) for (let x = 6; x < 480; x += 16) {
    let px = x, py = y;
    c.moveTo(x, y);
    for (let step = 0; step < 12; step++) {
      const u = b.magneticX(px, py), v = b.magneticY(px, py), m = Math.hypot(u, v);
      if (m < .03) break;
      px += 1.4 * u / m;
      py += 1.4 * v / m;
      c.lineTo(px, py);
    }
  }
  c.stroke();
}
