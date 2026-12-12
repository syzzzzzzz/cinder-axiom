import type { SimulationEngine } from '../core/SimulationEngine';
import type { WebGLRenderer } from './WebGLRenderer';
import { ScienceRaster } from './ScienceRaster';

const cycle = [0, 3, 4, 5, 6] as const;
const names = ['standard', 'light', 'albedo', 'thermal', 'airflow', 'atmosphere', 'sdf'] as const;

export class ScienceDisplay {
  mode = 0;
  private raster?: ScienceRaster;
  private image?: ImageData;
  private ctx: CanvasRenderingContext2D | null = null;
  private invalid = true;
  private probeU = -1;
  private probeV = -1;
  private lastProbe = -Infinity;
  private readonly probe: HTMLElement;

  constructor(
    private readonly select: HTMLSelectElement,
    private readonly surface: HTMLCanvasElement,
    private readonly worldCanvas: HTMLCanvasElement,
    private readonly legend: HTMLElement,
    private readonly renderer: WebGLRenderer | null,
  ) {
    if (!renderer) this.ctx = surface.getContext('2d');
    for (const [mode, title] of [[5, '氧气与热解气'], [6, 'JFA 距离场']] as const) {
      if (!select.querySelector('option[value="' + mode + '"]')) select.add(new Option(title, String(mode)));
    }
    this.probe = legend.querySelector('#fieldProbe')!;
    worldCanvas.addEventListener('pointermove', (e) => {
      if (this.mode < 3) return;
      const r = worldCanvas.getBoundingClientRect();
      this.probeU = (e.clientX - r.left) / r.width;
      this.probeV = (e.clientY - r.top) / r.height;
    });
    worldCanvas.addEventListener('pointerleave', () => { this.probeU = -1; });
  }

  cycleMode() {
    const at = cycle.findIndex((v) => v === this.mode);
    this.select.value = String(cycle[(at + 1) % cycle.length]);
    this.select.dispatchEvent(new Event('change'));
  }

  selectMode(mode: number) {
    if (mode === this.mode && this.worldCanvas.dataset.scienceView) return;
    this.mode = mode;
    this.lastProbe = -Infinity;
    const name = names[mode] ?? 'standard';
    this.worldCanvas.dataset.scienceView = name;
    this.legend.dataset.field = name;
    this.legend.hidden = mode < 3;
    this.surface.hidden = Boolean(this.renderer) || this.legend.hidden || mode === 6;
    this.invalid = true;
  }

  /** Upload RGBA without reallocating a texture or an ImageData when the camera moves. */
  draw(sim: SimulationEngine, x: number, y: number, w: number, h: number, changed: boolean) {
    if (this.mode < 3) return;
    if (this.mode === 6) {
      this.probe.textContent = this.renderer?.jfaAvailable
        ? 'JFA · 至不透明墙的欧氏距离 · 等距线 8 px · 深色为墙'
        : 'JFA 距离场不可用：需要支持浮点渲染目标的 WebGL2。';
      return;
    }
    if (!this.raster || this.raster.width !== w || this.raster.height !== h) {
      this.raster = new ScienceRaster(w, h);
      this.image = this.renderer ? undefined : new ImageData(this.raster.bytes, w, h);
      this.invalid = true;
    }
    const time = performance.now();
    if (time - this.lastProbe >= 160) {
      this.lastProbe = time;
      const u = this.probeU < 0 ? 0.5 : this.probeU;
      const v = this.probeU < 0 ? 0.5 : this.probeV;
      const wx = x + Math.max(0, Math.min(w - 1, Math.floor(u * w)));
      const wy = y + Math.max(0, Math.min(h - 1, Math.floor(v * h)));
      const f = sim.airflow;
      const value = this.mode === 3
        ? sim.world.temp[wy * sim.world.width + wx] + ' °C'
        : this.mode === 5 ? 'O₂ ' + (100 * sim.atmosphere.oxygenAt(wx, wy)).toFixed(0) +
          '%（青） · 热解气 ' + (100 * sim.atmosphere.fuelAt(wx, wy)).toFixed(0) + '%（橙红）'
        : 'v (' + f.velocityX(wx, wy).toFixed(2) + ', ' + f.velocityY(wx, wy).toFixed(2) +
          ') · p ' + f.pressureAt(wx, wy).toFixed(2);
      const state = this.mode === 5 && !sim.atmosphere.enabled ? '气体演化已关闭 · 场值冻结 · ' : '';
      const text = state + (this.probeU < 0 ? '中心' : '探针') + ' (' + wx + ', ' + wy + ') · ' + value;
      if (this.probe.textContent !== text) this.probe.textContent = text;
    }
    if (!changed && !this.invalid) return;
    if (this.mode === 3) this.raster.thermal(sim.world, x, y);
    else if (this.mode === 5) this.raster.atmosphere(sim.atmosphere, sim.airflow, x, y);
    else this.raster.airflow(sim.airflow, x, y);
    if (this.renderer) this.renderer.uploadScience(this.raster.bytes);
    else if (this.image) this.ctx?.putImageData(this.image, 0, 0);
    this.invalid = false;
  }
}
