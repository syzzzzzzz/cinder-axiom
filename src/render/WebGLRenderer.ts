import { motionProbeScale, postQuality, selectLightingBackend } from './RenderQuality';
/// <reference types="vite/client" />
import { rcRecoveryBlock, disableRcAfterFailure, RcSubmissionError, RcRecoveryDelay } from './RcCompatibility';
import { GpuProfiler, identifyRenderer } from './GpuProfiler';
import type { SimulationEngine } from '../core/SimulationEngine';
import { W, H } from '../core/materials';
import { bindLocalAmbient, type LightField, type LightingOptions } from './LightField';
import { RenderPrograms } from './RenderPrograms';
import { DeferredPipeline } from './DeferredPipeline';
import type { Program, Target } from './GLPasses';
import { bindFullscreenTriangle, createLightingGraph, type LightingGraph } from './LightingGraph';
import { ProbePhotometer, type Pin, type Reading } from './ProbePhotometer';
import { OpticalBenchPass } from './OpticalBenchPass';
import { RadianceCascades } from './RadianceCascades';
export type LightingBackend = 'auto' | 'legacy' | 'rc' | 'split';
type Format = 'RGBA16F' | 'RGBA8';
/** The simulation and GPU share only the two CPU byte buffers. Input row 0 is game-top;
 * intermediate FBOs follow GL's bottom-origin convention and are never CPU-read back. */
export class WebGLRenderer extends RenderPrograms {
  private meter?: ProbePhotometer;
  private meterUnavailable = false;
  private drawSerial = 0; private meteredFrame = 0;
  private lightCurrent = false;
  private hasPins = false; private nextScienceLight = 0;
  sampleProbeLight(pins: readonly Pin[], tick: number, ox: number, oy: number, accept: Reading,
    sourceTick = tick) {
    this.hasPins = pins.length > 0;
    if (!this.hasPins && !this.meter?.pending) return;
    if (!this.active || this.gl.isContextLost() || this.meterUnavailable) return;
    try {
      if (pins.length && !this.meter) this.meter = new ProbePhotometer(this.gl);
      this.meter?.poll(tick, accept);
      if (!this.meter || !pins.length || !this.lightCurrent || sourceTick < 0) return;
      if (this.meteredFrame === this.drawSerial) return;
      this.meteredFrame = this.drawSerial;
      const b = this.effectiveBackend;
      if (b === 'lost' || (b !== 'legacy' && this.cascade >= 0)) return;
      const graph = this.lastMotion ? this.graph.motion : this.graph.full;
      const legacy = graph.history[this.historyIndex].texture;
      this.meter.submit(pins, sourceTick, this.drawSerial, ox, oy, this.width, this.height,
        legacy, this.rc?.photometricTexture ?? legacy, b === 'rc' ? 1 : b === 'split' ? 2 : 0, this.split);
    } catch {
      this.meter?.dispose(); this.meter = undefined; this.meterUnavailable = true;
    }
  }
  readonly optics=new OpticalBenchPass();
  sampleCarbon(sim: SimulationEngine, epoch: number, running: boolean) {
    if (!this.field.carbon.count && !this.optics.carbon.stats) return;
    const mode = this.effectiveBackend;
    const valid = running && (mode === 'rc' || mode === 'split') && this.lightCurrent && !this.rcDirty;
    const tex = valid && this.cascade < 0 ? this.rc?.photometricTexture : null;
    this.optics.carbon.update(this.gl, sim, epoch, this.field.carbon, tex ?? null);
  }
  getOpticalMetrics(){return this.optics.metrics();}
  private timer!: GpuProfiler;
  private info!: ReturnType<typeof identifyRenderer>;
  getGpuMetrics() { return this.timer.snapshot(); }
  getRendererInfo() { return this.info; }
  private displayTime() {
    const time = this.canvas.ownerDocument?.timeline?.currentTime;
    return typeof time === 'number' ? time : null;
  }
  pollGpuFrame() { if (this.active && !this.gl.isContextLost()) this.timer.poll(this.displayTime()); }
  drainGpuSamples() { return this.timer.drain(); }
  private rc: RadianceCascades | null = null;
  get rcWork(){return this.rc?.work??null;}
  private rcDirty = true;
  multiBounceGI = true;
  private bounceSettling = 0;
  private rcBloom: { first: Target; half: Target; spread: Target } | null = null;
  private rcBloomDirty = true;
  private rcTexture: WebGLTexture | null = null;
  backend: LightingBackend = 'auto';
  split = 0.5;
  cascade = -1;
  jfaAcceleration = true;
  get jfaAvailable() { return this.rcAvailable && Boolean(this.rc?.sdfAvailable); }
  private rcFailure: string | null = null;
  get rcBlockReason() { return this.rcFailure ?? rcRecoveryBlock(); }
  get rcAvailable() { return this.active && this.rc !== null && !this.rcBlockReason && !this.gl.isContextLost(); }
  get effectiveBackend() {
    if (this.gl.isContextLost() || !this.active) return this.deferred?.preparing ? 'preparing' : 'lost';
    return selectLightingBackend(this.backend, this.rcAvailable);
  }
  gradeBiome = 0; readonly postShock = new Float32Array(4);
  private width = W; private height = H;
  private albedo!: WebGLTexture;
  private science!: WebGLTexture;
  private scienceBytes?: Uint8ClampedArray<ArrayBuffer>;
  private meta!: WebGLTexture;
  private vao!: WebGLVertexArrayObject;
  private programs!: Record<'lighting' | 'denoise' | 'bloom' | 'composite', Program>;
  private graph!: LightingGraph;
  private active = false;
  readonly deferred?: DeferredPipeline;
  private readonly recoveryDelay = new RcRecoveryDelay();
  private historyIndex = 0; private validHistory = false;
  private frame = 0; private settling = 12;
  private bloomDirty = true;
  private lastOptions: LightingOptions | null = null;
  private prevAmbient = -1;
  private prevRays = -1;
  private prevMode = -1;
  private prevMotion = false;
  private lastMotion = false;
  private actualFormat: Format = 'RGBA8';
  get format(): Format { return this.actualFormat; }
  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly field: LightField,
    private readonly notice: HTMLParagraphElement,
    scheduled = false,
  ) {
    super();
    const gl = this.contextFor(canvas);
    this.gl = gl;
    this.timer = new GpuProfiler(gl);
    this.info = identifyRenderer(gl);
    this.width = field.width; this.height = field.height;
    if (scheduled) this.deferred = new DeferredPipeline(gl, canvas, notice);
    else this.initialize();
    canvas.addEventListener('webglcontextlost', this.onLost);
    canvas.addEventListener('webglcontextrestored', this.onRestore);
    if (scheduled) void this.prepare(true);
  }
  private prepare(firstPaint = false) {
    void this.deferred?.start(() => this.initialize(), () => this.redraw(), firstPaint);
  }
  private redraw() { if (this.lastOptions) this.draw(performance.now(), this.lastOptions, this.lastMotion); }
  private readonly onLost = (event: Event) => {
    event.preventDefault();
    this.deferred?.cancel();
    this.recoveryDelay.cancel();
    this.canvas.dataset.lightingBackend = 'lost';
    this.meter = undefined; this.meterUnavailable = false;
    this.optics.release(true);
    this.timer.dispose(true);
    this.active = false;
    this.rcBloom = null; this.rc = this.rcTexture = null;
    this.invalidate();
    this.notice.textContent = '图形上下文已断开，正在等待恢复。';
    this.notice.hidden = false;
  };
  private readonly onRestore = () => {
    this.recoveryDelay.cancel();
    try {
      // All names allocated in the lost context are invalid, including extensions.
      this.timer = new GpuProfiler(this.gl);
      this.info = identifyRenderer(this.gl);
      this.programHandles = [];
      this.textures = [];
      this.fbos = [];
      this.historyIndex = 0;
      if (this.deferred) { this.prepare(); return; }
      this.initialize();
      this.redraw();
      if (this.active && !this.gl.isContextLost()) this.notice.hidden = true;
    } catch (e) {
      this.notice.textContent = '光影恢复失败，请刷新。' + String(e);
      this.notice.hidden = false;
    }
  };
  private suspendAfterSubmission() {
    this.active = false; // resize records dimensions but never allocates on this generation.
    this.canvas.dataset.lightingBackend = 'lost';
    this.notice.textContent = '光影提交异常，正在恢复。';
    this.notice.hidden = false;
    this.recoveryDelay.wait(() => {
      if (this.gl.isContextLost()) return; // onRestore handles a real loss.
      try {
        this.release(); this.initialize();
        this.redraw();
        this.notice.hidden = true;
      } catch (error) {
        this.notice.textContent = '光影恢复失败，请刷新。'+String(error);
      }
    });
  }
  private allocateGraph() {
    const g = this.gl;
    this.albedo = this.texture(this.width, this.height, g.RGBA8, g.NEAREST);
    this.meta = this.texture(this.width, this.height, g.RGBA8, g.NEAREST);
    this.science = this.texture(this.width, this.height, g.RGBA8, g.NEAREST);
    const t = this.textures.length,
      f = this.fbos.length;
    const graphFor = (internal: number) => createLightingGraph(g, this.width, this.height, internal,
      this.target.bind(this));
    let hdr = false;
    if (g.getExtension('EXT_color_buffer_float')) {
      try {
        this.graph = graphFor(g.RGBA16F);
        hdr = true;
      } catch {
        this.rollbackTargets(t, f);
      }
    }
    if (!hdr) this.graph = graphFor(g.RGBA8);
    if (hdr && !this.rcBlockReason) {
      const t0 = this.textures.length, f0 = this.fbos.length;
      try {
        const glow = (n: number) => this.target(Math.ceil(this.width/n),Math.ceil(this.height/n),g.RGBA16F,g.LINEAR);
        this.rcBloom = { first: glow(4), half: glow(8), spread: glow(4) };
        this.rc = new RadianceCascades(g, this.width, this.height);
      } catch (error) {
        this.rollbackTargets(t0, f0); this.rcBloom = null;
        this.rcFailure='RC 初始化失败：'+String(error); console.warn(this.rcFailure);
      }
    }
    if(!hdr)this.rcFailure='浮点帧缓冲不可用';
    this.actualFormat = hdr ? 'RGBA16F' : 'RGBA8';
    this.canvas.dataset.lightFormat = this.actualFormat;
    g.bindFramebuffer(g.FRAMEBUFFER, null);
  }
  resize(width: number, height: number) {
    this.field.resize(width, height);
    if (this.width === width && this.height === height) return;
    this.scienceBytes = undefined;
    this.width = width; this.height = height;
    this.historyIndex = 0;
    this.invalidate();
    if (this.gl.isContextLost() || !this.active) return;
    this.meter?.dispose(); this.meter = undefined;
    this.optics.release();
    this.rc?.dispose();
    this.rcBloom = null; this.rc = this.rcTexture = null;
    this.rollbackTargets(0, 0);
    try {
      this.allocateGraph();
      this.upload();
    } catch (e) {
      this.active = false;
      this.release();
      throw e;
    }
  }
  private initialize() {
    this.active = false;
    try {
      this.rcFailure = null;
      this.programs = this.createPrograms();
      this.vao = bindFullscreenTriangle(this.gl);
      this.allocateGraph();
      this.active = true;
      if (this.scienceBytes) this.uploadScience(this.scienceBytes);
      this.invalidate();
      this.upload();
    } catch (e) {
      this.active = false;
      this.release();
      throw e;
    }
  }
  private release() {
    const g = this.gl;
    this.meter?.dispose(); this.meter = undefined;
    this.optics.release();
    this.rc?.dispose();
    this.rcBloom = null; this.rc = this.rcTexture = null;
    this.rollbackTargets(0, 0);
    for (const p of this.programHandles) g.deleteProgram(p);
    this.programHandles = [];
    if (this.vao) g.deleteVertexArray(this.vao);
  }
  dispose() {
    this.deferred?.cancel();
    this.recoveryDelay.cancel();
    this.timer.dispose(this.gl.isContextLost());
    this.canvas.removeEventListener('webglcontextlost', this.onLost);
    this.canvas.removeEventListener('webglcontextrestored', this.onRestore);
    if (!this.gl.isContextLost()) this.release();
    this.active = false;
  }
  invalidate() {
    this.lightCurrent = false;
    this.meter?.invalidate();
    this.optics.reset();
    this.rc?.invalidateBounce();
    this.bounceSettling = 4;
    this.validHistory = false;
    this.frame = 0;
    this.settling = 12;
    this.bloomDirty = this.rcDirty = true;
  }
  upload(geometry = true) {
    if (!this.active || this.gl.isContextLost()) return;
    this.bounceSettling = 4;
    this.settling = 12;
    this.bloomDirty = this.rcDirty = true;
    const W = this.width,
      H = this.height,
      g = this.gl;
    g.activeTexture(g.TEXTURE0);
    if (geometry) {
      g.bindTexture(g.TEXTURE_2D, this.albedo);
      g.texSubImage2D(g.TEXTURE_2D, 0, 0, 0, W, H, g.RGBA, g.UNSIGNED_BYTE, this.field.albedo);
    }
    this.rc?.invalidateSdf(geometry);
    g.bindTexture(g.TEXTURE_2D, this.meta);
    g.texSubImage2D(g.TEXTURE_2D, 0, 0, 0, W, H, g.RGBA, g.UNSIGNED_BYTE, this.field.meta);
  }
  uploadScience(bytes: Uint8ClampedArray<ArrayBuffer>) {
    this.scienceBytes = bytes;
    const g = this.gl;
    if (!this.active || g.isContextLost()) return;
    this.bind(4, this.science);
    g.texSubImage2D(g.TEXTURE_2D, 0, 0, 0, this.width, this.height, g.RGBA, g.UNSIGNED_BYTE, bytes);
  }
  private kawase(src: WebGLTexture, dst: Target, mode: number, offset: number) {
    const g = this.gl,
      p = this.programs.bloom;
    this.use(p, dst);
    this.bind(0, src);
    g.uniform1i(p.u.u_mode, mode);
    g.uniform1f(p.u.u_offset, offset); g.uniform1i(p.u.u_postTier, postQuality(this.profile));
    this.triangle();
  }
  /** now is requestAnimationFrame's timestamp in milliseconds. Ambient is linear [0,1]. */
  draw(now: number, options: LightingOptions, motion = false) {
    this.lastMotion = motion;
    if (this.lastOptions) Object.assign(this.lastOptions, options);
    else this.lastOptions = { ...options };
    const g = this.gl;
    if (!this.active || g.isContextLost() || !g.drawingBufferWidth || !g.drawingBufferHeight) return;
    const graph = this.graph,
      p = this.programs,
      mode = options.mode === 4 ? 0 : options.mode >= 3 ? 2 : options.mode;
    const targets = motion ? graph.motion : graph.full;
    const rays = motion ? 8 : options.rays >= 32 ? 32 : options.rays >= 24 ? 24 : 16;
    const ambient = Math.max(0, Math.min(1, options.ambient));
    if (
      this.prevMotion !== motion ||
      this.prevRays !== rays ||
      this.prevAmbient !== ambient ||
      (this.prevMode === 2 && mode !== 2)
    )
      this.invalidate();
    this.prevMotion = motion; this.prevRays = rays; this.prevAmbient = ambient; this.prevMode = mode;
    g.bindVertexArray(this.vao);
    let effective = selectLightingBackend(this.backend, this.rcAvailable);
    const tier = postQuality(this.profile);
    this.timer.beginFrame(effective, this.displayTime());
    try {
      const sdf = options.mode === 6 && this.rcAvailable ? this.rc?.distanceTexture(this.meta, this.timer) : null;
      const scienceMeter = mode === 2 && this.hasPins && now >= this.nextScienceLight;
      if (scienceMeter) this.nextScienceLight = now + 150;
      const lightPass = mode !== 2 || scienceMeter;
      const needsRC = this.rcDirty || !this.rcTexture || this.bounceSettling > 0;
      if (lightPass && effective !== 'legacy' && this.rc && needsRC) {
        try {
          this.rc.surfaceColor = this.albedo;
          this.rc.probeScale = motionProbeScale(this.profile?.rcScale ?? 1, motion);
          this.rc.reduced = this.profile?this.profile.tier==='LOW':this.adaptiveTier===2;
          this.rc.multiBounceGI = this.multiBounceGI && !this.rc.reduced && (this.profile?.multiBounce??true);
          this.bounceSettling = this.rc.multiBounceGI ? Math.max(0,this.bounceSettling-1) : 0;
          this.rc.jfaAcceleration = this.jfaAcceleration;
          this.rcTexture = this.rc.render(this.meta, this.cascade, ambient, this.field, this.timer);
          this.rcDirty = false;
          this.rcBloomDirty = true;
        } catch (error) {
          // A lost device is not evidence that the RC pass itself failed.
          if (g.isContextLost() || error instanceof RcSubmissionError && error.glCode === g.CONTEXT_LOST_WEBGL) return;
          disableRcAfterFailure();
          this.timer.cancel();
          this.rcFailure='RC 绘制失败：'+String(error); console.warn(this.rcFailure);
          if (error instanceof RcSubmissionError && error.glCode === g.INVALID_OPERATION) {
            this.suspendAfterSubmission();
            return;
          }
          this.rc.dispose();
          this.rc = this.rcTexture = null;
          effective = 'legacy';
          this.invalidate();
        }
        g.bindVertexArray(this.vao);
      }
      this.canvas.dataset.lightingBackend = effective;
      if (lightPass && effective !== 'rc' && this.settling > 0) {
        this.timer.stage('legacyMs');
        this.settling--;
        this.use(p.lighting, targets.light);
        this.bind(0, this.meta);
        g.uniform1i(p.lighting.u.u_pointCount, this.field.pointCount);
        g.uniform4fv(p.lighting.u['u_pointPos[0]'], this.field.pointPositions);
        g.uniform4fv(p.lighting.u['u_pointColor[0]'], this.field.pointColors);
        g.uniform4fv(p.lighting.u.u_lightBounds, this.field.bounds);
        g.uniform1i(p.lighting.u.u_useLightBounds, 1);
        g.uniform1i(p.lighting.u.u_frameIndex, this.frame);
        g.uniform1i(p.lighting.u.u_rayCount, rays);
        g.uniform1f(p.lighting.u.u_ambient, ambient);
        bindLocalAmbient(g,p.lighting.u,this.field);
        this.triangle();
        const n = 1 - this.historyIndex;
        this.use(p.denoise, targets.history[n]);
        this.bind(0, targets.light.texture);
        this.bind(1, targets.history[this.historyIndex].texture);
        this.bind(2, this.meta);
        g.uniform1i(p.denoise.u.u_historyValid, this.validHistory ? 1 : 0);
        this.triangle();
        this.historyIndex = n;
        this.validHistory = true;
        this.frame = (this.frame + 1) & 4095;
      }
      this.timer.stage('bloomCompositeMs');
      const post = tier < 3 && (this.profile?.postProcessing ?? true);
      if (post && mode === 0 && effective !== 'legacy' && this.rcBloomDirty && this.rcTexture && this.rcBloom) {
        const { first, half, spread } = this.rcBloom;
        this.kawase(this.rcTexture, first, 3, 1);
        this.kawase(first.texture, half, 1, 1);
        if (tier === 1) this.kawase(half.texture, spread, 2, 1.35);
        this.rcBloomDirty = false;
      }
      if (post && mode === 0 && this.bloomDirty) {
        this.bloomDirty = false;
        const b = graph.bloom;
        this.kawase(this.meta, b[0], 0, 1); // extract raw emission; also converts its row orientation
        this.kawase(b[0].texture, b[1], 1, 1);
        if (!motion) {
          this.kawase(b[1].texture, b[2], 1, 1.25);
          this.kawase(b[2].texture, b[1], 2, 1.25);
          this.kawase(b[1].texture, b[0], 2, 1);
        }
      }
      const caustics=this.optics.render(g,this.width,this.height,this.meta,effective!=='legacy',mode===0 && tier<3);
      this.use(p.composite, null);
      this.bind(0, this.albedo); this.bind(1, this.meta);
      this.bind(2, targets.history[this.historyIndex].texture);
      this.bind(3, graph.bloom[motion ? 1 : 0].texture);
      this.bind(4, this.science);
      this.bind(5, this.rcTexture ?? targets.history[this.historyIndex].texture);
      this.bind(6, (tier === 1 ? this.rcBloom?.spread : this.rcBloom?.half)?.texture ?? graph.bloom[0].texture);
      g.uniform1i(p.composite.u.u_postTier, tier); g.uniform1i(p.composite.u.u_gradeBiome, this.gradeBiome);
      g.uniform4fv(p.composite.u.u_shock, this.postShock);
      this.bind(8, sdf ?? this.meta); g.uniform1i(p.composite.u.u_sdfAvailable, sdf ? 1 : 0);
      this.bind(7,caustics??this.meta);g.uniform1i(p.composite.u.u_hasCaustics,caustics?1:0);
      g.uniform1i(p.composite.u.u_backend, effective === 'rc' ? 1 : effective === 'split' ? 2 : 0);
      g.uniform1f(p.composite.u.u_split, this.split);
      g.uniform1i(p.composite.u.u_skipBloom,post?0:1);
      g.uniform1i(p.composite.u.u_ssrSteps, this.reflectionSteps);
      g.uniform1i(p.composite.u.u_debugMode, options.mode);
      g.uniform1i(p.composite.u.u_heatEnabled, post && options.heat && !motion ? 1 : 0);
      g.uniform1f(p.composite.u.u_time, (now * 0.001) % 65536);
      this.triangle();
      this.drawSerial++;
      this.lightCurrent = lightPass;
    } catch (error) {
      this.timer.cancel();
      if (!g.isContextLost()) throw error;
    } finally { if (!g.isContextLost()) this.timer.endFrame(); }
  }
}
