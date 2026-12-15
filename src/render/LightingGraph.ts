import type { GL, Target } from './GLPasses';

type LightTargets = { light: Target; history: [Target, Target] };
export type LightingGraph = { full: LightTargets; motion: LightTargets; bloom: [Target, Target, Target] };

export function createLightingGraph(gl: GL, width: number, height: number, internal: number,
  target: (w: number, h: number, internal: number, filter: number) => Target): LightingGraph {
  const hw = Math.ceil(width / 2), hh = Math.ceil(height / 2);
  const qw = Math.ceil(hw / 2), qh = Math.ceil(hh / 2);
  const lightTargets = (w: number, h: number): LightTargets => ({
    light: target(w, h, internal, gl.NEAREST),
    history: [target(w, h, internal, gl.LINEAR), target(w, h, internal, gl.LINEAR)],
  });
  return {
    full: lightTargets(hw, hh), motion: lightTargets(qw, qh),
    bloom: [
      target(hw, hh, internal, gl.LINEAR),
      target(qw, qh, internal, gl.LINEAR),
      target(Math.ceil(qw / 2), Math.ceil(qh / 2), internal, gl.LINEAR),
    ],
  };
}

export function bindFullscreenTriangle(g: GL) {
  const vao = g.createVertexArray();
  if (!vao) throw new Error('无法分配全屏三角形');
  g.bindVertexArray(vao);
  g.disable(g.DEPTH_TEST);
  g.disable(g.BLEND);
  g.disable(g.SCISSOR_TEST);
  g.pixelStorei(g.UNPACK_ALIGNMENT, 1);
  g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, 0);
  g.activeTexture(g.TEXTURE0);
  return vao;
}
