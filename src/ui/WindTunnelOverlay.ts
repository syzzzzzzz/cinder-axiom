import type { SimulationEngine } from '../core/SimulationEngine';
import type { Fixture } from './WindTunnelShowcase';

const PRESSURE = Array.from({length: 33}, (_, i) => {
  const a = Math.abs(i - 16) / 16 * 0.55;
  return i < 16 ? 'rgba(62,155,255,' + a + ')' : 'rgba(251,146,71,' + a + ')';
});
const COLORS = { blower: '#e8be75', suction: '#91bcea', rake: '#88dcc2' };
/** False colour is only a display transfer function. Zero relative pressure is transparent. */
export class WindTunnelOverlay {
  readonly canvas = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D;
  constructor(stage: HTMLElement) {
    this.canvas.id = 'windFieldOverlay'; this.canvas.hidden = true;
    this.canvas.setAttribute('aria-hidden', 'true');
    stage.append(this.canvas);
    this.ctx = this.canvas.getContext('2d')!;
  }
  private x = -1;
  private y = -1;
  viewChanged(v: { x: number; y: number; width: number; height: number }) {
    return this.x !== v.x || this.y !== v.y || this.canvas.width !== v.width || this.canvas.height !== v.height;
  }
  draw(sim: SimulationEngine, fixtures: readonly (Fixture | undefined)[], chosen: number,
    arrows: boolean, pressure: boolean, draft: Fixture | null, view: {x:number;y:number;width:number;height:number}) {
    const { world, airflow: flow } = sim, c = this.ctx;
    if (this.canvas.width !== view.width) this.canvas.width = view.width;
    if (this.canvas.height !== view.height) this.canvas.height = view.height;
    this.x = view.x; this.y = view.y;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, view.width, view.height);
    c.translate(-view.x, -view.y);
    if (pressure) {
      for (let y = 2; y < world.height; y += 4) for (let x = 2; x < world.width; x += 4) {
        const p = flow.staticPressureAt(x, y);
        if (Math.abs(p) < 0.015) continue;
        c.fillStyle = PRESSURE[16 + Math.round(16 * Math.tanh(p * 0.53))];
        c.fillRect(x - 2, y - 2, 4, 4);
      }
    }
    if (arrows) {
      c.lineWidth = 0.65; c.strokeStyle = '#a4ebe9';
      c.beginPath();
      for (let y = 6; y < world.height; y += 12) for (let x = 6; x < world.width; x += 12) {
        const u = flow.velocityX(x, y), v = flow.velocityY(x, y), mag = Math.hypot(u, v);
        if (mag < 0.045) continue;
        const scale = Math.min(8, 2.2 * Math.log1p(mag * 3.4)) / mag;
        const dx = u * scale, dy = v * scale, x1 = x + dx, y1 = y + dy;
        c.moveTo(x, y); c.lineTo(x1, y1);
        c.lineTo(x1 - dx * 0.33 + dy * 0.25, y1 - dy * 0.33 - dx * 0.25);
        c.moveTo(x1, y1); c.lineTo(x1 - dx * 0.33 - dy * 0.25, y1 - dy * 0.33 + dx * 0.25);
      }
      c.stroke();
    }
    const traces = flow.tracers;
    if (traces.active) {
      c.fillStyle = 'rgba(198,239,218,0.83)';
      for (let i = 0; i < traces.life.length; i++) if (traces.life[i]) {
        c.fillRect(Math.floor(traces.x[i]), Math.floor(traces.y[i]), 1, 1);
      }
    }
    for (let i = 0; i < fixtures.length; i++) {
      const f = fixtures[i];
      if (f && flow.devices.has(i)) this.device(f, i === chosen);
    }
    if (draft) this.device(draft, true);
  }
  private device(f: Fixture, selected: boolean) {
    const c = this.ctx;
    c.save(); c.translate(f.x + 0.5, f.y + 0.5); c.rotate(f.angle);
    c.fillStyle = '#17252b'; c.strokeStyle = COLORS[f.kind]; c.lineWidth = selected ? 1.4 : 0.8;
    c.beginPath(); c.rect(-5, -3.5, 8, 7); c.fill(); c.stroke();
    c.beginPath();
    if (f.kind === 'rake') {
      c.moveTo(2, -6); c.lineTo(2, 6);
      for (let y = -6; y <= 6; y += 3) { c.moveTo(2, y); c.lineTo(5, y); }
    } else {
      const tip = f.kind === 'blower' ? 6 : -2, base = f.kind === 'blower' ? 1 : 4;
      c.moveTo(base, -2.5); c.lineTo(tip, 0); c.lineTo(base, 2.5);
    }
    c.stroke(); c.restore();
  }
}
