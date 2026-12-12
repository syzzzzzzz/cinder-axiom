import { buildStencil, type StencilJob } from '../physics/StencilKernel';

self.onmessage = ({ data: j }: MessageEvent<StencilJob>) => {
  for (let color = 0; color < 4; color++) buildStencil(j.mask, j.w, j.h, j.out, color);
  self.postMessage(j, { transfer: [j.mask.buffer, j.out.buffer] });
};

export type { StencilJob };
