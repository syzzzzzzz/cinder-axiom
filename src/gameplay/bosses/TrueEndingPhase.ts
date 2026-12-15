import type { SimulationEngine } from '../../core/SimulationEngine';
import * as M from '../../core/materials';
import { local } from '../../lore/ClueChainRegistry';
import { conductiveArc } from '../ConductiveArc';
import { castFieldSpell } from '../WandFieldSpells';
import type { Player } from '../Player';

// Two distinct returned forces release the core. Never use frame time or player damage totals as a key.
export const lawState = () => ({ ticks: 0, chilled: false, grounded: false, fractured: false,
  thermalPulses: 0, fluxPulses: 0, tremors: 0, charge: 0 });
export type LawState = ReturnType<typeof lawState>;
const count = (q: LawState) => Number(q.chilled) + Number(q.grounded) + Number(q.fractured);
export const coreOpen = (q: LawState) => count(q) >= 2;

export function lawHint(q: LawState) {
  if (coreOpen(q)) return local('裂隙已开 · 击破炉心', 'Breach open · strike the core');
  return local('任选两项：急冷、导电、震碎', 'Use two: cold, current, impact') + ' · ' + count(q) + '/2';
}

export function intercept(q: LawState, source: string, projectile?: string) {
  if (coreOpen(q)) return false;
  const cause = source + ':' + (projectile ?? '');
  if (/CRYO_JET|PRESSURE_WATER|BRINE_ORB|急冷/.test(cause)) q.chilled = true;
  if (/环境电弧|环境涡流|电击|CHAIN_LIGHTNING|FLUX_PULSE/.test(cause)) q.grounded = true;
  if (/环境碎片|环境断链|环境落石|下砸|振波|环境刚体砸击|震波|RAIL_IMPULSE/.test(cause)) q.fractured = true;
  return true;
}

function sample(q: LawState, s: SimulationEngine, x: number, y: number) {
  const w = s.world;
  let cold = 0;
  for (let dy = -40; dy <= 40; dy++) {
    const edge = Math.floor(Math.sqrt(1600 - dy * dy));
    for (let dx = -edge; dx <= edge; dx++) {
      const i = (y + dy) * w.width + x + dx;
      const m = w.mat[i];
      if (m === M.WATER || m === M.BRINE || m === M.CRYO_GEL) {
        if (w.temp[i] < 70) cold++;
        if (w.flags[i] & M.ELECTRIC) q.grounded = true;
      }
      if (m === M.MAGNET || m === M.AC_COIL) q.grounded = true;
    }
  }
  if (cold >= 4) q.chilled = true;
}

const noop = () => {};
export function stepLaws(q: LawState, s: SimulationEngine, x: number, y: number, p: Player) {
  q.ticks++;
  if (!coreOpen(q) && q.ticks % 3 === 0) sample(q, s, x, y);
  const cycle = q.ticks % 180;
  q.charge = cycle >= 138 ? 180 - cycle : 0;
  if (cycle !== 0) return;
  q.thermalPulses++;
  q.fluxPulses++;
  q.tremors++;
  s.airflow.impulse(x, y, 112, 8);
  const side = p.x < x ? -1 : 1;
  // The coolant, coil and impact all couple through the real world, not a cutscene overlay.
  for (const sign of [-1, 1]) {
    const ax = x + sign * 37;
    castFieldSpell(s, 'FLUX_PULSE', ax, y, 0, sign);
    conductiveArc(s, ax, y, 96, [], undefined, noop, noop);
    for (let j = -8; j <= 8; j++) s.thermal.depositEnergy(ax, y + j, 380);
  }
  for (let offset = -24; offset <= 24; offset += 6) {
    const a = x + side * 70 + offset, b = y - 78;
    const i = a + b * s.world.width;
    if (s.world.mat[i] === M.AIR && s.brush(a, b, 0, M.STONE)) {
      if (!s.particles.lift(i, side * .7, 1.1)) s.brush(a, b, 0, M.AIR);
    }
  }
  const dx = p.x + p.width * .5 - x, dy = p.y + p.height * .5 - y;
  if (Math.hypot(dx, dy) < 105) {
    p.vx += Math.sign(dx) * 1.8;
    p.vy -= .9;
    p.hurt(7, '法则重构 · 落石震波');
  }
}

export function drawLaws(c: CanvasRenderingContext2D, q: LawState) {
  c.save();
  const colors = ['#80e3ff', '#ffce72', '#fff1dd'];
  const keys = [q.chilled, q.grounded, q.fractured];
  const r = 46 + q.charge * .46;
  for (let i = 0; i < 3; i++) {
    const a = i * 2 * Math.PI / 3 + q.ticks * .018;
    c.beginPath();
    c.strokeStyle = keys[i] ? '#695548' : colors[i];
    c.lineWidth = q.charge ? 2.2 : 1.2;
    c.arc(0, 0, r, a, a + 1.92);
    c.stroke();
  }
  c.restore();
}
