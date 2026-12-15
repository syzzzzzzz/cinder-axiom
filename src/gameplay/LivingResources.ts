import type { SimulationEngine } from '../core/SimulationEngine';
import { ACID_GAS, BRINE, LIQUID, phase, SMOKE, STEAM, WATER } from '../core/materials';

export const BASE_HEALTH = 100;
export const PRESSURE_CAPACITY = 100;
export const WOUND_TICKS = 216;
const FILM_TICKS = 300, SHELL_TICKS = 660;
export const livingResources = () => ({
  maxHealth: BASE_HEALTH, pressure: PRESSURE_CAPACITY, breath: 1,
  wound: 0, woundTicks: 0, wounds: [] as { left: number; amount: number }[],
  film: 0, filmTicks: 0, shell: 0, shellTicks: 0,
  wetLatch: false, washLatch: false,
});
export type LivingResources = ReturnType<typeof livingResources>;
const unit = (v: number) => Math.max(0, Math.min(1, v));

export function validLivingResources(r: LivingResources, glass = false) {
  return Array.isArray(r.wounds) && r.wounds.length <= 13 &&
    r.wounds.every(w => w && Number.isFinite(w.amount) && w.amount > 0 &&
      Number.isSafeInteger(w.left) && w.left > 0 && w.left <= WOUND_TICKS) &&
    Math.abs(r.wounds.reduce((n, w) => n + w.amount, 0) - r.wound) < 1e-8 &&
    Number.isSafeInteger(r.maxHealth) && r.maxHealth >= BASE_HEALTH * (glass ? .75 : 1) &&
    Number.isFinite(r.pressure) && r.pressure >= 0 && r.pressure <= PRESSURE_CAPACITY &&
    Number.isFinite(r.breath) && r.breath >= 0 && r.breath <= 1 &&
    Number.isFinite(r.wound) && r.wound >= 0 && r.wound <= r.maxHealth &&
    Number.isSafeInteger(r.woundTicks) && r.woundTicks >= 0 && r.woundTicks <= WOUND_TICKS &&
    Number.isFinite(r.film) && r.film >= 0 && r.film <= 10 &&
    Number.isSafeInteger(r.filmTicks) && r.filmTicks >= 0 && r.filmTicks <= FILM_TICKS &&
    Number.isFinite(r.shell) && r.shell >= 0 && r.shell <= 24 &&
    Number.isSafeInteger(r.shellTicks) && r.shellTicks >= 0 && r.shellTicks <= SHELL_TICKS &&
    typeof r.wetLatch === 'boolean' && typeof r.washLatch === 'boolean';
}

function tallyWounds(r: LivingResources) {
  let total = 0;
  for (const w of r.wounds) total += w.amount;
  r.wound = total;
  r.woundTicks = r.wounds.at(-1)?.left ?? 0;
}
export function addWound(r: LivingResources, amount: number) {
  if (amount <= 0) return;
  r.wounds.push({ left: WOUND_TICKS, amount });
  tallyWounds(r);
}
export function consumeWound(r: LivingResources, amount: number) {
  while (r.wounds.length && amount > 0) {
    const w = r.wounds[0], n = Math.min(w.amount, amount);
    amount -= n; w.amount -= n;
    if (w.amount <= 1e-9) r.wounds.shift();
  }
  tallyWounds(r);
}
function ageWounds(r: LivingResources) {
  if (!r.woundTicks) return;
  for (const w of r.wounds) w.left--;
  while (r.wounds.length && !r.wounds[0].left) r.wounds.shift();
  tallyWounds(r);
}

export function acquireShell(r: LivingResources) {
  r.shell = 24; r.shellTicks = SHELL_TICKS;
}

export function absorbDamage(r: LivingResources, amount: number, source: string) {
  if (/火焰|灼烧|火球|游火灵|回燃|熔岩|火星/.test(source)) {
    const spent = Math.min(r.film, amount * .72);
    r.film -= spent; amount -= spent;
  }
  if (!/窒息|缺氧|溺水|高压/.test(source)) {
    const spent = Math.min(r.shell, amount * (/电击|腐蚀|酸/.test(source) ? .35 : .8));
    r.shell -= spent; amount -= spent;
  }
  return amount;
}

export function sampleLivingResources(r: LivingResources, sim: SimulationEngine, x: number, y: number) {
  const w = sim.world, ax = Math.floor(x), ay = Math.floor(y), k = ay * w.width + ax;
  const head = w.mat[k], torso = w.mat[k + 4 * w.width], alternate = w.mat[k + 1];
  const immersed = Number(phase[head] === LIQUID) + Number(phase[alternate] === LIQUID);
  const vx = sim.airflow.velocityX(x, y), vy = sim.airflow.velocityY(x, y);
  const oxygen = unit(sim.atmosphere.oxygenAt(x, y));
  const fouling = head === SMOKE || head === ACID_GAS || alternate === SMOKE || alternate === ACID_GAS;
  const circulation = Math.min(1, (Math.abs(vx) + Math.abs(vy)) * .45);
  r.breath = immersed ? (immersed === 2 ? .035 : .14) :
    (.06 + .94 * oxygen * oxygen) * (fouling ? .32 : 1) * (.88 + .12 * circulation);
  const plume = sim.airflow.plumeAt(x, y + 4);
  const positive = Math.max(0, sim.airflow.pressureAt(x, y));
  const steam = head === STEAM || torso === STEAM;
  const lift = Math.max(0, -vy) * .75 + positive * .12 + (plume ? .55 : 0) + (steam ? .7 : 0);
  r.pressure = Math.min(PRESSURE_CAPACITY, r.pressure + .25 * r.breath + Math.min(3.4, lift));
  ageWounds(r);
  if (r.filmTicks > 0 && --r.filmTicks === 0) r.film = 0;
  if (r.shellTicks > 0 && --r.shellTicks === 0) r.shell = 0;
  const wet = head === WATER || torso === WATER || head === BRINE || torso === BRINE;
  if (wet && !r.wetLatch && !r.filmTicks) { r.film = 10; r.filmTicks = FILM_TICKS; }
  r.wetLatch = wet;
  const wash = wet || steam && w.temp[head === STEAM ? k : k + 4 * w.width] < 95;
  const newlyWashed = wash && !r.washLatch;
  r.washLatch = wash;
  return newlyWashed;
}
