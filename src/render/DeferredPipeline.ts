import { displayShaderSources, fullscreenSource } from './RenderPrograms';
import { cascadeShaderSources } from './RadianceCascades';
import photometer from './shaders/probe_photometer.frag?raw';
import { afterPaint, discardWarmPrograms, warmPrograms } from './ShaderWarmup';
import { rcRecoveryBlock } from './RcCompatibility';
import type { GL } from './GLPasses';

/** Browser startup/restoration only. Benchmark renderers retain eager construction. */
export class DeferredPipeline {
  private generation = 0;
  private outcome: boolean | null = null;
  private readonly listeners: ((ready: boolean) => void)[] = [];
  preparing = false;
  constructor(private readonly gl: GL, private readonly canvas: HTMLCanvasElement,
    private readonly notice: HTMLParagraphElement) {}

  onReady(listener: (ready: boolean) => void) {
    if (this.outcome === null) this.listeners.push(listener);
    else listener(this.outcome);
  }
  private finish(ready: boolean) {
    this.preparing = false;
    this.outcome = ready;
    this.canvas.dataset.renderInit = ready ? 'ready' : 'failed';
    for (const listener of this.listeners.splice(0)) listener(ready);
  }
  cancel() {
    this.generation++;
    this.preparing = false;
    this.outcome = null;
    discardWarmPrograms(this.gl);
  }
  async start(initialize: () => void, draw: () => void, firstPaint = false) {
    const generation = ++this.generation, gl = this.gl;
    const valid = () => this.generation === generation && !gl.isContextLost();
    this.preparing = true;
    this.canvas.dataset.renderInit = 'preparing';
    try {
      if (firstPaint) { await afterPaint(); await afterPaint(); }
      if (!valid()) return;
      const sources = gl.getExtension('EXT_color_buffer_float') && !rcRecoveryBlock()
        ? [...displayShaderSources, ...cascadeShaderSources] : displayShaderSources;
      await warmPrograms(gl, fullscreenSource, [...sources, photometer], valid);
      if (!valid()) return;
      initialize();
      draw();
      this.notice.hidden = true;
      this.finish(true);
    } catch (error) {
      if (!valid()) return;
      this.notice.textContent = 'WebGL 初始化失败：' + String(error);
      this.notice.hidden = false;
      this.finish(false);
    } finally {
      if (valid()) discardWarmPrograms(gl);
    }
  }
}
