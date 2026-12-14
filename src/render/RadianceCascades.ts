/// <reference types="vite/client" />
import type { GpuProfiler } from './GpuProfiler';
import { GLPasses, type GL, type Program, type Target } from './GLPasses';
import { distanceShaderSources, JumpFloodSDF } from './JumpFloodSDF';
import { createRadianceLayout } from './RadianceLayout';
import { bindLocalAmbient, type LocalAmbient } from './LightField';
import fullscreen from './shaders/fullscreen.vert?raw';
import { RadianceAtlas } from './RadianceAtlas';
import { RcSubmissionError } from './RcCompatibility';
import normalSrc from './shaders/rc_normal.frag?raw';
import traceSrc from './shaders/rc_trace.frag?raw';
import mergeSrc from './shaders/rc_merge.frag?raw';
import averageSrc from './shaders/rc_average.frag?raw';
import resolveSrc from './shaders/rc_resolve.frag?raw';

export const cascadeShaderSources = [normalSrc, mergeSrc, averageSrc, resolveSrc, ...distanceShaderSources,
  traceSrc] as const;

type Lamps = { pointCount: number; pointPositions: Float32Array; pointColors: Float32Array } & Partial<LocalAmbient>;

/** Top-origin atlas data and near/far ping-pong never alias. Only resolve flips Y.
 * All radiance is linear, alpha is remaining transmittance until final resolve.
 * Trace reads last frame’s physical MRT attachment; resolve replaces it only after all rays finish. */
export class RadianceCascades extends GLPasses {
  private readonly layout;
  private sdf: JumpFloodSDF | null = null;
  jfaAcceleration = true;
  distanceTexture(meta: WebGLTexture, timer?: GpuProfiler) {
    if (this.sdf?.dirty) {
      timer?.stage('jfaSdfMs');
      this.sdf.update(meta);
    }
    return this.sdf?.textureHandle ?? null;
  }
  invalidateSdf(geometry=true) { this.sdf?.invalidate(); if(geometry)this.normalDirty=true; }
  /** RC resolve MRT 1: linear incoming flux + direct, excluding bloom and display/exposure gains. */
  get photometricTexture() { return this.history; }
  get sdfAvailable() { return this.sdf !== null; }
  private trace!: Program;
  private merge!: Program;
  private average!: Program;
  private resolve!: Program;
  private atlas:RadianceAtlas|null=null;
  private normal!:Program;
  private gradient!:Target;
  private normalDirty=true;
  private firstSubmission=true;
  readonly work={scale:0,atlasWidth:0,atlasHeight:0,traceFragments:0,mergeFragments:0,levels:0};
  private output!: Target;
  private history!: WebGLTexture;
  private historyReady = false;
  surfaceColor: WebGLTexture | null = null;
  multiBounceGI = true;
  reduced = false;
  // Compress only the probe lattice; opaque walls, transport and final resolve stay full resolution.
  probeScale = 1;
  invalidateBounce() { this.historyReady = false; }
  constructor(gl: GL, width: number, height: number) {
    super();
    this.gl = gl;
    this.layout = createRadianceLayout(width, height);
    const { atlasWidth: w, atlasHeight: h } = this.layout;
    if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('RC 需要浮点帧缓冲');
    if (Math.max(w,h) > gl.getParameter(gl.MAX_TEXTURE_SIZE)) throw new RangeError('RC 视口过大');
    const v = this.shader(gl.VERTEX_SHADER, fullscreen, 'RC triangle');
    try {
      this.normal=this.program(v,normalSrc,'RC optical normals',['u_meta'],[]);
      this.gradient=this.target(width,height,gl.RGBA16F,gl.NEAREST);
      this.trace=this.program(v,traceSrc,'RC interval',['u_meta'],
        ['u_probeScale','u_level','u_interval','u_skipRefraction','u_stepBudget']);
      // Lack of a renderable full-precision distance target must not disable RC.
      try { this.sdf = new JumpFloodSDF(gl, v, width, height); }
      catch (error) { console.warn('JFA unavailable; using DDA', error); }
      gl.useProgram(this.trace.handle);
      gl.uniform1i(gl.getUniformLocation(this.trace.handle, 'u_sdfTex'), 3);
      gl.uniform1i(gl.getUniformLocation(this.trace.handle, 'u_gradient'), 4);
      this.trace.u.u_jfaAcceleration = gl.getUniformLocation(this.trace.handle, 'u_jfaAcceleration');
      gl.uniform1i(gl.getUniformLocation(this.trace.handle,'u_prevIrradianceTex'),1);
      gl.uniform1i(gl.getUniformLocation(this.trace.handle,'u_surfaceColor'),2);
      this.trace.u.u_bounceRho=gl.getUniformLocation(this.trace.handle,'u_bounceRho');
      this.merge=this.program(v,mergeSrc,'RC merge',['u_meta','u_near','u_far'],
        ['u_probeScale','u_level','u_boundary']);
      this.average=this.program(v,averageSrc,'RC angular integral',['u_field'],['u_level']);
      this.resolve=this.program(v,resolveSrc,'RC resolve',['u_meta','u_field'],
        ['u_probeScale','u_level','u_debug','u_ambient','u_ambientZone','u_ambientScale','u_pointCount',
          'u_pointPos[0]','u_pointColor[0]']);
      const target=(x:number,y:number)=>this.target(x,y,gl.RGBA16F,gl.NEAREST);

      this.output=target(width,height);
      this.history=this.texture(width,height,gl.RGBA16F,gl.NEAREST);
      gl.bindFramebuffer(gl.FRAMEBUFFER,this.output.fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT1,gl.TEXTURE_2D,this.history,0);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0,gl.COLOR_ATTACHMENT1]);
      if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw new Error('RC MRT 不完整');
      gl.clearBufferfv(gl.COLOR,1,new Float32Array(4));
    } catch (e) { this.dispose(); throw e; }
    finally { gl.deleteShader(v); }
  }
  render(meta: WebGLTexture, selectedCascade=-1, ambient=.065, lamps?: Lamps, timer?: GpuProfiler): WebGLTexture {
    const g=this.gl, {levels}=this.layout;
    const dbg=selectedCascade>=0, reduced=this.reduced&&!dbg;
    const scale=dbg?1:this.probeScale;
    const w=32*Math.ceil(this.layout.width*scale/32), h=32*Math.ceil(this.layout.height*scale/32);
    if(!this.atlas || this.atlas.width!==w || this.atlas.height!==h){
      this.atlas?.dispose();this.atlas=new RadianceAtlas(g,w,h);this.historyReady=false;this.firstSubmission=true;
    }
    const {raw,pong,irradiance}=this.atlas;
    this.work.scale=scale;this.work.atlasWidth=w;this.work.atlasHeight=h;
    this.work.traceFragments=this.work.mergeFragments=this.work.levels=0;
    if(!reduced && this.normalDirty){
      timer?.stage('rcTraceMs');
      this.use(this.normal,this.gradient);this.bind(0,meta);this.triangle();this.normalDirty=false;
    }
    const far=reduced?(scale===1?3:2):4;
    const stop=dbg?Math.min(4,Math.trunc(selectedCascade)):reduced&&scale===1?1:0;
    const sdf = this.jfaAcceleration ? this.sdf : null;
    if (sdf?.dirty) {
      timer?.stage('jfaSdfMs');
      sdf.update(meta);
    }
    let field=pong[0];
    for(let c=far;c>=stop;c--){
      const v=levels[c], dst=c===far?field:raw;
      timer?.stage('rcTraceMs');
      this.use(this.trace,dst); this.bind(0,meta);
      g.viewport(0,0,w,h);g.uniform1f(this.trace.u.u_probeScale,scale);
      this.bind(3, sdf?.textureHandle ?? meta);this.bind(4,this.gradient.texture);
      g.uniform1i(this.trace.u.u_jfaAcceleration, sdf ? 1 : 0);
      this.bind(1,this.history);this.bind(2,this.surfaceColor??meta);
      const bounce = this.multiBounceGI && this.historyReady && !dbg;
      g.uniform1f(this.trace.u.u_bounceRho, bounce ? .42 : 0);
      g.uniform1i(this.trace.u.u_level,c);
      g.uniform1i(this.trace.u.u_skipRefraction,reduced?1:0);
      // The coarser first probe must still trace from its origin, not past the nearest wall.
      const start=reduced&&c===stop?0:v.tMin;
      g.uniform2f(this.trace.u.u_interval,start,v.tMax);
      g.uniform1i(this.trace.u.u_stepBudget,2*(v.tMax-start)+4);
      this.triangle();this.work.traceFragments+=w*h;this.work.levels++;
      if(this.firstSubmission&&c===far)this.checkSubmission();
      if(c<far){
        const dstMerged=pong[field===pong[0]?1:0];
        timer?.stage('rcMergeMs');
        this.use(this.merge,dstMerged); this.bind(0,meta);this.bind(1,raw.texture);this.bind(2,field.texture);
        g.viewport(0,0,w,h);g.uniform1f(this.merge.u.u_probeScale,scale);
        g.uniform1i(this.merge.u.u_level,c);g.uniform1f(this.merge.u.u_boundary,v.tMax);
        this.triangle();this.work.mergeFragments+=w*h;field=dstMerged;
      }
    }
    timer?.stage('rcResolveMs');
    this.use(this.average,irradiance);
    const pitch=levels[stop].spacing;
    g.viewport(0,0,w/pitch,h/pitch);
    this.bind(0,field.texture);g.uniform1i(this.average.u.u_level,stop);this.triangle();
    this.use(this.resolve,this.output);this.bind(0,meta);this.bind(1,irradiance.texture);
    const u=this.resolve.u;
    g.uniform1f(u.u_probeScale,scale);
    g.uniform1i(u.u_level,stop);g.uniform1i(u.u_debug,dbg?1:0);g.uniform1f(u.u_ambient,ambient);
    bindLocalAmbient(g,u,lamps);
    g.uniform1i(u.u_pointCount,lamps?.pointCount??0);
    if(lamps?.pointCount){
      g.uniform4fv(u['u_pointPos[0]'],lamps.pointPositions);
      g.uniform4fv(u['u_pointColor[0]'],lamps.pointColors);
    }
    this.triangle();
    // ANGLE can reject a translated dynamic pixel executable at first draw, after link succeeded.
    // Check once per graph, never poll getError in the steady-state render loop.
    if(this.firstSubmission){
      this.firstSubmission=false;
      this.checkSubmission();
    }
    this.historyReady=!dbg&&this.multiBounceGI;
    return this.output.texture;
  }
  private checkSubmission() {
    const code=this.gl.getError();
    if(code!==this.gl.NO_ERROR)throw new RcSubmissionError(code);
  }
  dispose() {
    this.atlas?.dispose();this.atlas=null;
    this.sdf?.dispose(); this.sdf = null;
    this.rollbackTargets(0,0);
    for(const p of this.programHandles)this.gl.deleteProgram(p);
    this.programHandles.length=0;
  }
}
