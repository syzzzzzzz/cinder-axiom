import { buildStencil } from './StencilKernel';

export interface StencilJob {
  mask: Uint8Array;
  out: Float32Array;
  w: number;
  h: number;
  revision: number;
}

self.onmessage = ({ data: j }: MessageEvent<StencilJob>) => {
  for (let color = 0; color < 4; color++) buildStencil(j.mask, j.w, j.h, j.out, color);
  self.postMessage(j, { transfer: [j.mask.buffer, j.out.buffer] });
};
