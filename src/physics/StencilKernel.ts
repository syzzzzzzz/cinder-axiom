export interface StencilJob {
  mask: Uint8Array;
  out: Float32Array;
  w: number;
  h: number;
  revision: number;
}

// 16 coarse wind cells correspond to one 64-world-pixel chunk. Share a read-only halo;
// each color writes only tile interiors. The same isolated kernel runs in both realms.
export function pressureCoefficient(mask: Uint8Array, i: number, w: number) {
  const open = 4 - mask[i - 1] - mask[i + 1] - mask[i - w] - mask[i + w];
  return mask[i] || !open ? 0 : 1 / open;
}

export function buildStencil(mask: Uint8Array, w: number, h: number, out: Float32Array, color: number) {
  for (let ty = (color >> 1) * 16; ty < h; ty += 32) {
    for (let tx = (color & 1) * 16; tx < w; tx += 32) {
      for (let y = Math.max(1, ty); y < Math.min(h - 1, ty + 16); y++) {
        for (let x = Math.max(1, tx); x < Math.min(w - 1, tx + 16); x++) {
          const i = y * w + x;
          out[i] = pressureCoefficient(mask, i, w);
        }
      }
    }
  }
}
