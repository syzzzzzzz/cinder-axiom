import * as M from './materials';
import type { GridWorld } from './GridWorld';
import type { AtmosphereField } from '../physics/AtmosphereField';

// Finite parcel budgets, normalized for the pixel solver (not laboratory units).
// Heating a neighbouring face pays out of the donor's sensible heat, never through an ignition roll.
type Change = (index: number, material: number) => void;
export class SurfaceFire {
  constructor(private w: GridWorld, private change: Change,
    private wake: (index: number) => void, private light: (index: number) => void) {}

  private temperature(i: number) { return this.w.temp[i] + this.w.tempFraction[i]; }

  private at(i: number, t: number) {
    this.w.temp[i] = Math.round(t);
    this.w.tempFraction[i] = t - this.w.temp[i];
  }

  private transfer(from: number, to: number, limit: number, exchange: number) {
    const w = this.w, tf = this.temperature(from), tt = this.temperature(to);
    if (tf <= tt) return;
    const cf = M.heatCapacity[w.mat[from]], ct = M.heatCapacity[w.mat[to]];
    const q = Math.min(limit, (tf - tt) * cf * ct / (cf + ct) * exchange);
    if (q < .01) return;
    this.at(from, tf - q / cf); this.at(to, tt + q / ct); this.wake(to);
    if (this.temperature(to) >= M.autoIgnitionTemp[w.mat[to]]) this.light(to);
  }

  flameContact(from: number, to: number, energy: number) {
    const t = this.temperature(to), m = this.w.mat[to], activation = M.autoIgnitionTemp[m] - t;
    this.transfer(from, to, energy, 1);
    // The first exposed film is thinner than a whole CA cell; the measured heat still comes
    // out of the donor. Ignition does not boost the bulk temperature or light a neighbour.
    if (activation > 0 && this.temperature(to) - t >= activation * (M.phase[m] === M.GAS ? .45 : .72)) this.light(to);
  }

  private warmFace(i: number, j: number, q: number) {
    const m = this.w.mat[j];
    if (M.ignition[m] && !(this.w.flags[j] & M.BURNING)) this.transfer(i, j, q, .12);
    else if (!M.ignition[m] && M.phase[m] === M.SOLID && M.thermalConductivity[m] > .2)
      this.transfer(i, j, q, .22);
  }

  // An exposed liquid has a thin vapour film. Only it, not the entire liquid pixel, must reach
  // ignition. Heat the actual receiver from this tick's released energy; stone/water stop the path.
  private surfaceFlux(i: number, x: number, y: number, dir: number, available: number) {
    const w = this.w, width = w.width, a = x + dir;
    if (a < 0 || a >= width) return 0;
    for (let d = 0; d < 3; d++) {
      const dy = d === 1 ? -1 : d >> 1;
      const b = y + dy, j = b * width + a, m = w.mat[j];
      if (b < 1 || b >= w.height - 1 || !M.ignition[m] || w.flags[j] & M.BURNING) continue;
      const liquid = M.phase[m] === M.LIQUID;
      const kindling = !dy && M.phase[m] === M.SOLID && (M.ignition[w.mat[j-width]] || M.ignition[w.mat[j+width]]) &&
        M.fuel[w.mat[i]] - w.burn[i] >= 5;
      if (!liquid && !kindling) continue;
      const side = i + dir, top = j - width;
      if (dy && w.mat[side] !== M.AIR && M.phase[w.mat[side]] !== M.GAS) continue;
      if (liquid && w.mat[top] !== M.AIR && M.phase[w.mat[top]] !== M.GAS) continue;
      const t = this.temperature(j), surfaceCapacity = M.heatCapacity[m] * (liquid ? .06 : .055);
      const debt = Math.max(0, M.autoIgnitionTemp[m] - t) * surfaceCapacity;
      const q = Math.min(available, Math.max(1, debt));
      this.at(j, t + q / M.heatCapacity[m]); this.wake(j);
      if (q >= debt) this.light(j);
      return q;
    }
    return 0;
  }

  // Combustible inventory is w.burn, transported by the CA and already part of PHS3.
  // AtmosphereField handles limited oxygen and advection before this step; no camera/level exception.
  consume(i: number, x: number, y: number, tick: number, air?: AtmosphereField) {
    const w = this.w, m = w.mat[i], p = M.properties[m], width = w.width;
    const oxygen = !air?.enabled || p.selfOxidizing ? 1 : Math.min(1, air.oxygenAt(x, y));
    const rate = Math.max(.15, (oxygen - .2) / .8);
    if ((tick + i) % (rate < .25 ? 3 : rate < .45 ? 2 : 1)) return;
    const q = 120 * p.combustionEnthalpy * rate, cap = p.heatCapacity;
    const left = this.surfaceFlux(i, x, y, -1, q * .39), right = this.surfaceFlux(i, x, y, 1, q * .39);
    this.at(i, this.temperature(i) + (q - left - right) / cap);
    if (x > 0) this.warmFace(i, i - 1, q * .55);
    if (x + 1 < width) this.warmFace(i, i + 1, q * .55);
    if (y > 0) this.warmFace(i, i - width, q * .75);
    if (i + width < w.size) this.warmFace(i, i + width, q * .35);

    const count = w.burn[i], up = i - width, leftOpen = x > 0 && w.mat[i-1] === M.AIR;
    const rightOpen = x+1 < width && w.mat[i+1] === M.AIR;
    const above = up >= 0 && w.mat[up] === M.AIR ? up :
      leftOpen && (!rightOpen || (count+i)%2) ? i-1 : rightOpen ? i+1 : -1;
    if (above >= 0 && count % 6 === 0) {
      // A plume carries heat from this exact surface. Never instantiate a free 760-degree parcel.
      const surface = this.temperature(i), gas = this.temperature(above);
      const qOut = Math.max(0, Math.min(440, (surface - gas) * cap * .30));
      if (qOut > 10) {
        const product = qOut * rate >= 165 ? M.FIRE : p.flameFume;
        this.change(above, product);
        this.at(above, gas + qOut / M.heatCapacity[product]); this.at(i, surface - qOut / cap);
        if (product === M.FIRE) w.life[above] = Math.min(M.aging[product], Math.ceil(qOut / 40));
        // Expanding gas loads the existing pressure solver only in an enclosed component.
        if (air?.enabled) air.steam.combustion(above % width, Math.floor(above / width), qOut / 3200);
      }
    }
    if (count) w.burn[i]--;
  }
}
