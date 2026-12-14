import { takeWarmProgram } from './ShaderWarmup';
const CLEAR = new Float32Array(4);
export type GL = WebGL2RenderingContext;
export type Program = { handle: WebGLProgram; u: Record<string, WebGLUniformLocation | null> };
export type Target = { texture: WebGLTexture; fbo: WebGLFramebuffer; w: number; h: number };
/** GL allocations shared by the legacy lighting and compositing graph. */
export class GLPasses {
  protected gl!: GL;
  protected programHandles: WebGLProgram[] = [];
  protected textures: WebGLTexture[] = [];
  protected fbos: WebGLFramebuffer[] = [];
  protected shader(type: number, source: string, label: string) {
    const g = this.gl,
      h = g.createShader(type);
    if (!h) throw new Error('无法建立着色器：' + label);
    g.shaderSource(h, source);
    g.compileShader(h);
    if (!g.getShaderParameter(h, g.COMPILE_STATUS)) {
      const log = g.getShaderInfoLog(h);
      g.deleteShader(h);
      throw new Error(label + ' 编译失败：' + log);
    }
    return h;
  }
  protected program(
    vertex: WebGLShader,
    fragment: string,
    label: string,
    samplers: readonly string[],
    uniforms: readonly string[],
  ): Program {
    const g = this.gl;
    const warm = takeWarmProgram(g, fragment);
    const frag = warm ? null : this.shader(g.FRAGMENT_SHADER, fragment, label);
    try {
      const handle = warm ?? g.createProgram();
      if (!handle) throw new Error('无法建立着色程序：' + label);
      this.programHandles.push(handle);
      if (frag) {
        g.attachShader(handle, vertex);
        g.attachShader(handle, frag);
        g.linkProgram(handle);
      }
      if (!g.getProgramParameter(handle, g.LINK_STATUS))
        throw new Error(label + ' 链接失败：' + g.getProgramInfoLog(handle));
      g.useProgram(handle);
      for (let i = 0; i < samplers.length; i++)
        g.uniform1i(g.getUniformLocation(handle, samplers[i]), i);
      const u: Record<string, WebGLUniformLocation | null> = Object.create(null);
      for (const name of uniforms) u[name] = g.getUniformLocation(handle, name);
      return { handle, u };
    } finally {
      if (frag) g.deleteShader(frag);
    }
  }

  protected texture(w: number, h: number, internal: number, filter: number): WebGLTexture {
    const g = this.gl,
      t = g.createTexture();
    if (!t) throw new Error('无法分配光影纹理');
    this.textures.push(t);
    g.bindTexture(g.TEXTURE_2D, t);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, filter);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, filter);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
    g.texStorage2D(g.TEXTURE_2D, 1, internal, w, h);
    return t;
  }
  protected target(w: number, h: number, internal: number, filter: number): Target {
    const g = this.gl,
      texture = this.texture(w, h, internal, filter),
      fbo = g.createFramebuffer();
    if (!fbo) throw new Error('无法分配光影帧缓冲');
    this.fbos.push(fbo);
    g.bindFramebuffer(g.FRAMEBUFFER, fbo);
    g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, texture, 0);
    const status = g.checkFramebufferStatus(g.FRAMEBUFFER);
    if (status !== g.FRAMEBUFFER_COMPLETE) throw new Error('光影帧缓冲不完整：' + status.toString(16));
    // Give an explicit defined value to history and optional branches on first use.
    g.clearBufferfv(g.COLOR, 0, CLEAR);
    return { texture, fbo, w, h };
  }
  protected rollbackTargets(texStart: number, fboStart: number) {
    const g = this.gl;
    g.bindFramebuffer(g.FRAMEBUFFER, null);
    while (this.fbos.length > fboStart) g.deleteFramebuffer(this.fbos.pop()!);
    while (this.textures.length > texStart) g.deleteTexture(this.textures.pop()!);
  }
  protected use(program: Program, target: Target | null) {
    const g = this.gl;
    g.bindFramebuffer(g.FRAMEBUFFER, target ? target.fbo : null);
    g.viewport(
      0,
      0,
      target ? target.w : g.drawingBufferWidth,
      target ? target.h : g.drawingBufferHeight,
    );
    g.useProgram(program.handle);
  }
  protected bind(unit: number, t: WebGLTexture) {
    const g = this.gl;
    g.activeTexture(g.TEXTURE0 + unit);
    g.bindTexture(g.TEXTURE_2D, t);
  }
  protected triangle() {
    this.gl.drawArrays(this.gl.TRIANGLES, 0, 3);
  }
}
