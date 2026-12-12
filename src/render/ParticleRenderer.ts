import { ParticlePool, EMBER } from '../physics/ParticlePool';
import { Explosions } from '../physics/Explosions';
import { BURNING, cssColor, MATERIAL_COUNT } from '../core/materials';
const colors = Array.from({ length: MATERIAL_COUNT }, (_, i) => cssColor(i));

export class ParticleRenderer {
  private had = false;
  constructor(
    private ctx: CanvasRenderingContext2D,
    private pool: ParticlePool,
    private fx: Explosions,
  ) {}
  setSource(pool: ParticlePool, fx: Explosions) {
    this.pool = pool;
    this.fx = fx;
    this.had = true;
  }
  draw(ox = 0, oy = 0) {
    const c = this.ctx,
      p = this.pool,
      f = this.fx,
      W = c.canvas?.width ?? 480,
      H = c.canvas?.height ?? 270;
    if (!(this.had || p.count || f.wave)) return;
    c.clearRect(0, 0, W, H);
    this.had = !!(p.count || f.wave);
    for (let n = 0; n < p.count; n++) {
      const i = p.active[n],
        x = (p.x[i] | 0) - ox,
        y = (p.y[i] | 0) - oy,
        ember = p.kind[i] === EMBER;
      if (x < -3 || y < -3 || x >= W + 3 || y >= H + 3) continue;
      if (ember) {
        c.fillStyle = p.life[i] > 17 ? '#ffe2a0' : '#f68342';
        if (p.life[i] > 19) {
          c.globalAlpha = 0.33;
          c.fillRect((x - p.vx[i] * 0.65) | 0, (y - p.vy[i] * 0.65) | 0, 1, 1);
          c.globalAlpha = 1;
        }
        c.fillRect(x, y, p.life[i] > 34 ? 2 : 1, 1);
      } else {
        c.fillStyle = colors[p.mat[i]];
        c.fillRect(x, y, 2, 2);
        if (p.flags[i] & BURNING) {
          c.fillStyle = '#ffd27a';
          c.fillRect(x, y, 1, 1);
        }
      }
    }
  }
}
