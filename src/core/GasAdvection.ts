import { physicsObserver } from './PhysicalObservations';
import type { SimulationEngine } from './SimulationEngine';
import { AIR, MOVED, SMOKE } from './materials';

const MAX_DRIFT = 6;
const STILL = 0.1;

// Independent of the reaction RNG: quiet wind must not change the baseline chemistry sequence.
function jitter(i: number, tick: number, salt: number) {
  let hash = Math.imul(i ^ salt, 0x45d9f3b) ^ Math.imul(tick, 0x27d4eb2d);
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
  return ((hash ^ (hash >>> 13)) & 255) / 256;
}

function offset(v: number, roll: number) {
  const length = Math.min(MAX_DRIFT, Math.abs(v));
  return length < STILL ? 0 : Math.sign(v) * Math.floor(length + roll);
}

/**
 * Couple a gas cell to wind (world pixels per fixed tick). Walk one pixel
 * at a time so high speed cannot teleport smoke through a thin wall.
 */
export function driftGas(sim: SimulationEngine, x: number, y: number, i: number) {
  const w = sim.world;
  const vx = sim.airflow.velocityX(x, y);
  const vy = sim.airflow.velocityY(x, y);
  if (Math.abs(vx) < STILL && Math.abs(vy) < STILL) return false;
  let dx = offset(vx, jitter(i, sim.ticks, 119));
  let dy = offset(vy, jitter(i, sim.ticks, 197));
  let px = x;
  let py = y;
  for (let step = 0; step < MAX_DRIFT && (dx || dy); step++) {
    if (dx) {
      const sx = Math.sign(dx);
      const nx = px + sx;
      const target = py * w.width + nx;
      if (nx >= 0 && nx < w.width && w.mat[target] === AIR && !(w.flags[target] & MOVED)) {
        px = nx;
        dx -= sx;
      } else dx = 0;
    }
    if (dy) {
      const sy = Math.sign(dy);
      const ny = py + sy;
      const target = ny * w.width + px;
      if (ny >= 0 && ny < w.height && w.mat[target] === AIR && !(w.flags[target] & MOVED)) {
        py = ny;
        dy -= sy;
      } else dy = 0;
    }
  }
  if (px === x && py === y) return false;
  if (w.mat[i] === SMOKE && py <= y-2 && vy < -1.5 && !sim.airflow.blastAt(x,y) && sim.airflow.plumeAt(x,y))
    physicsObserver(w)?.event('plumeLift');
  sim.move(x, y, i, px, py, py * w.width + px);
  return true;
}
