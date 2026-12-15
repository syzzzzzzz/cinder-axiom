import type { GL } from './GLPasses';

const contexts = new WeakMap<GL, Map<string, WebGLProgram>>();
type ParallelCompiler = { readonly COMPLETION_STATUS_KHR: number };

/** Start only after a document has painted. Fallback submits one program per turn. */
export function afterPaint() {
  return new Promise<void>(resolve => requestAnimationFrame(() => {
    setTimeout(resolve, 0);
  }));
}

export function takeWarmProgram(g: GL, fragment: string) {
  const pool = contexts.get(g), program = pool?.get(fragment);
  if (program) pool?.delete(fragment);
  return program;
}

export function discardWarmPrograms(g: GL) {
  const pool = contexts.get(g);
  contexts.delete(g);
  if (pool && !g.isContextLost()) for (const program of pool.values()) g.deleteProgram(program);
}

function submitShader(g: GL, kind: number, source: string) {
  const shader = g.createShader(kind);
  if (!shader) throw new Error('着色器初始化资源不足');
  g.shaderSource(shader, source);
  g.compileShader(shader);
  return shader;
}

/** Do not call compile/link status or bind a program until the driver reports completion.
 * A synchronous driver is isolated to one pass per turn (not advertised as async compilation).
 * Context generation tokens prevent an old job from publishing into a newly restored device.
 */
export async function warmPrograms(g: GL, vertexSource: string, fragments: readonly string[], valid: () => boolean) {
  const parallel: ParallelCompiler | null = g.getExtension('KHR_parallel_shader_compile');
  const pool = new Map<string, WebGLProgram>();
  let vertex: WebGLShader | undefined;
  let committed = false;
  try {
    for (const fragment of fragments) {
      if (!valid() || g.isContextLost()) return;
      vertex ??= submitShader(g, g.VERTEX_SHADER, vertexSource);
      const shader = submitShader(g, g.FRAGMENT_SHADER, fragment);
      try {
        const program = g.createProgram();
        if (!program) throw new Error('着色程序初始化资源不足');
        pool.set(fragment, program);
        g.attachShader(program, vertex);
        g.attachShader(program, shader);
        g.linkProgram(program);
        if (!parallel) g.getProgramParameter(program, g.LINK_STATUS);
      } finally { g.deleteShader(shader); }
      await afterPaint();
    }
    if (parallel) {
      while (valid() && !g.isContextLost()) {
        let complete = true;
        for (const program of pool.values()) {
          if (!g.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)) complete = false;
        }
        if (complete) break;
        await afterPaint();
      }
    }
    if (!valid() || g.isContextLost()) return;
    discardWarmPrograms(g);
    contexts.set(g, pool);
    committed = true;
  } finally {
    if (!g.isContextLost() && valid()) {
      if (vertex) g.deleteShader(vertex);
      if (!committed) for (const program of pool.values()) g.deleteProgram(program);
    }
  }
}
