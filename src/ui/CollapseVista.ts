import { AIR, WATER } from '../core/materials';
import type { GridWorld } from '../core/GridWorld';
import type { CollapseLab, LabCue } from '../game/CollapseLab';

const rock = ['#434b48', '#515950', '#62695b', '#6b6d5d', '#75715f'];
const water = ['#17464b', '#194e54', '#1b595e', '#1d6468'];

function backdrop(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.fillStyle = '#131b1b'; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#192323';
  for (let i = 0; i < w; i += 8) ctx.fillRect(i, 0, .13, h);
  for (let i = 0; i < h; i += 8) ctx.fillRect(0, i, w, .13);
  const g = ctx.createRadialGradient(36, 36, 2, 42, 49, 67);
  g.addColorStop(0, '#d5a46d3d'); g.addColorStop(1, '#0c181818');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#897c5b';
  ctx.font = '2px monospace';
  ctx.fillText('A / LOAD PATH', 75, 22);
  ctx.fillText('B / IMMERSION', 75, 63);
  ctx.strokeStyle = '#756b48'; ctx.lineWidth = .16;
  ctx.beginPath(); ctx.moveTo(71, 24); ctx.lineTo(112, 24);
  ctx.moveTo(71, 65); ctx.lineTo(112, 65); ctx.stroke();
}

function splash(ctx: CanvasRenderingContext2D, tick: number, cue: LabCue) {
  const t = tick - cue.tick;
  if (t < 0 || t > 22) return;
  // Only the accent is illustrative; the liquid cells themselves are drawn from the simulation.
  ctx.strokeStyle = '#b8fbec'; ctx.fillStyle = '#a9f5e8'; ctx.lineWidth = .38;
  ctx.globalAlpha = Math.max(0, 1 - t / 23);
  const width = 3 + t * .68;
  ctx.beginPath();
  ctx.ellipse(cue.x, cue.y, width, 1 + t * .045, 0, 0, 2 * Math.PI);
  ctx.stroke();
  for (let i = 0; i < 21; i++) {
    const dx = (i - 10) * .125, dy = 1.08 + (i * 13 % 9) * .14;
    const rise = dy * t - t * t * .077;
    if (rise > 0) ctx.fillRect(cue.x + dx * (t + 2), cue.y - rise, .38 + (i % 3) * .16, .52);
  }
  ctx.globalAlpha = 1;
}

export function paintChamber(
  ctx: CanvasRenderingContext2D, world: GridWorld, lab: CollapseLab, w: number, h: number, scale: number,
) {
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  backdrop(ctx, w, h);
  const { mat } = world, support = lab.structures.support;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, m = mat[i];
    if (m === AIR) continue;
    if (m === WATER) {
      ctx.fillStyle = mat[i - w] === WATER ? water[(x + (y >> 2)) >> 3 & 3] : '#5ab5b6';
    } else {
      const row = y >> 2, seam = (x + (row & 1) * 3) % 7 === 0 || y % 4 === 0;
      const shade = ((Math.imul((x + (row & 1) * 3) / 7 | 0, 19) ^ row * 37) >>> 2) % rock.length;
      ctx.fillStyle = mat[i - w] === AIR ? '#ada986' : rock[seam ? 0 : shade];
    }
    ctx.fillRect(x, y, 1, 1);
  }
  for (const b of lab.structures.bodies?.bodies ?? []) {
    ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.angle);
    for (let i = 0; i < b.n; i++) {
      ctx.fillStyle = rock[(i * 11 ^ i >> 2) % rock.length];
      ctx.fillRect(b.lx[i] - .5, b.ly[i] - .5, 1.01, 1.01);
    }
    ctx.restore();
  }
  const p = lab.simulation.particles;
  ctx.fillStyle = '#d0bb8a';
  for (let i = 0; i < p.count; i++) {
    const id = p.active[i]; ctx.fillRect(p.x[id] - .45, p.y[id] - .45, .9, .9);
  }

  if (support?.warningCount) {
    ctx.strokeStyle = '#fac277'; ctx.lineWidth = .24;
    support.forEachWarning((x, y, remaining) => {
      ctx.globalAlpha = .62 + .35 * (remaining % 5) / 5;
      ctx.strokeRect(x - 8, y - 6, 16, 12);
      ctx.beginPath(); ctx.moveTo(x - 3, y - 8); ctx.lineTo(x + 1, y - 3);
      ctx.lineTo(x - 1, y); ctx.lineTo(x + 4, y + 5); ctx.stroke();
    });
    ctx.globalAlpha = 1;
  }
  const cue = lab.cues.find(c => c.kind === 'splash');
  if (cue) splash(ctx, lab.tick, cue);
  if (!lab.cues.length) {
    ctx.strokeStyle = '#e8ac63'; ctx.lineWidth = .22; ctx.setLineDash([1, .6]);
    ctx.strokeRect(32.75, 28, 6.5, 5); ctx.setLineDash([]);
  }
}
