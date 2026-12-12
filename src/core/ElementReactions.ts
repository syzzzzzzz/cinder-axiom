import { lightFuel } from './Combustion';
import { physicsObserver } from './PhysicalObservations';
import * as M from './materials';
import type { GridWorld } from './GridWorld';
import type { AtmosphereField } from '../physics/AtmosphereField';

import { Contact, type ReactionRule } from '../physics/ReactionRegistry';

/** Independent stream: legacy scenes never consume an extra chemistry draw. */
export class ElementReactions {
  readonly events = { frozen: 0, quenched: 0, drilled: 0, tarGas: 0, evaporated: 0, flashed: 0, absorbed: 0, baked: 0 };
  private readonly lastMelt: Int32Array;
  private readonly columnDepth: Uint8Array;
  private seed = 0x366bd0ad;
  constructor(
    private readonly w: GridWorld,
    private readonly write: (i: number, m: number) => void,
    private readonly wake: (i: number) => void,
  ) { this.lastMelt = new Int32Array(w.width).fill(-2); this.columnDepth = new Uint8Array(w.width); }
  reset(seed: number) {
    this.lastMelt.fill(-2); this.columnDepth.fill(0);
    this.seed = seed || 1;
    const e = this.events;
    e.frozen = e.quenched = e.drilled = e.tarGas = e.evaporated = e.flashed = e.absorbed = e.baked = 0;
  }
  private random() {
    let s = this.seed;
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
    this.seed = s;
    return (s >>> 0) / 4294967296;
  }
  private neighbor(i: number, x: number, d: number) {
    const w = this.w;
    if (d === 0) return x ? i - 1 : -1;
    if (d === 1) return x + 1 < w.width ? i + 1 : -1;
    if (d === 2) return i - w.width;
    return i + w.width < w.mat.length ? i + w.width : -1;
  }
  contact(i: number, x: number, y: number, j: number, rule: ReactionRule, air?: AtmosphereField) {
    const w = this.w, e = this.events;
    if (rule.kind === Contact.Freeze) {
      // Use only locally contiguous coolant. A finite donor cannot absorb beyond its boiling plateau.
      const freeze = Math.min(0,M.freezePoint[M.WATER]);
      const need = Math.max(0,(w.temp[j]+w.tempFraction[j])*M.heatCapacity[M.WATER]
        -freeze*M.heatCapacity[M.ICE]+rule.enthalpyDelta+w.phaseHeat[j]);
      let available = 0;
      for (let d = -1; d < 4; d++) {
        const k = d < 0 ? i : this.neighbor(i,x,d);
        if (k >= 0 && w.mat[k] === M.CRYO_GEL) available += this.coldRoom(k);
      }
      if (available < need) return;
      let due = need;
      for (let d = -1; d < 4 && due > 0; d++) {
        const k = d < 0 ? i : this.neighbor(i,x,d);
        if (k < 0 || w.mat[k] !== M.CRYO_GEL) continue;
        const share = Math.min(due,this.coldRoom(k)); due -= share;
        if (!share) continue;
        this.payCoolant(k,share);
        this.wake(k);
      }
      this.write(j,rule.productB); this.setTemp(j,freeze);
      e.frozen++; physicsObserver(w)?.frozen(e.frozen);
    } else if (rule.kind === Contact.ColdQuench) {
      const budget = (w.temp[j]+w.tempFraction[j])*M.heatCapacity[M.LAVA]
        + (w.temp[i]+w.tempFraction[i])*M.heatCapacity[M.CRYO_GEL]+w.phaseHeat[i]+w.phaseHeat[j];
      const nitrogen = Math.min(-20,w.temp[i]);
      this.write(j,rule.productB); this.write(i,rule.productA);
      const t = (budget+rule.enthalpyDelta-nitrogen*M.heatCapacity[M.COLD_NITROGEN])
        / M.heatCapacity[M.OBSIDIAN];
      w.temp[j] = Math.round(t); w.tempFraction[j] = t-w.temp[j]; w.temp[i] = nitrogen;
      air?.quenchPulse(x,y,rule.pressureDelta);
      e.quenched++; physicsObserver(w)?.event('quench');
    } else if (rule.kind === Contact.Absorb && w.moisture[i] <= 223) {
      // 32 moisture units represent one whole parcel of water, referenced at ambient.
      const heat = (w.temp[j]+w.tempFraction[j]-20)*M.heatCapacity[M.WATER]+w.phaseHeat[j];
      this.setTemp(i,w.temp[i]+w.tempFraction[i]+heat/M.heatCapacity[M.MUD]);
      this.write(j,rule.productB);
      w.moisture[i] += 32; this.wake(i);
      e.absorbed++;
    }
  }
  private coldRoom(i: number) {
    const w = this.w;
    const t = w.temp[i]+w.tempFraction[i], plateau = M.boilPoint[M.CRYO_GEL];
    if (t > plateau) return 0;
    return (plateau-t)*M.heatCapacity[M.CRYO_GEL]+Math.max(0,M.latentVaporization[M.CRYO_GEL]-w.phaseHeat[i]);
  }
  private payCoolant(i: number,amount: number) {
    const w = this.w, t = w.temp[i]+w.tempFraction[i], plateau = M.boilPoint[M.CRYO_GEL];
    const sensible = Math.max(0,(plateau-t)*M.heatCapacity[M.CRYO_GEL]);
    this.setTemp(i,Math.min(plateau,t+amount/M.heatCapacity[M.CRYO_GEL]));
    w.phaseHeat[i] += Math.max(0,amount-sensible);
    if (w.phaseHeat[i] >= M.latentVaporization[M.CRYO_GEL]-0.001) {
      this.write(i,M.COLD_NITROGEN); this.setTemp(i,plateau);
    }
  }
  private setTemp(i: number,t: number) {
    this.w.temp[i] = Math.round(t); this.w.tempFraction[i] = t-this.w.temp[i];
  }
  private dry(i: number,x: number,air?: AtmosphereField) {
    const w = this.w, cap = M.heatCapacity[M.MUD], boil = M.boilPoint[M.WATER];
    // Binding includes the reference water's sensible energy; pay the balance at vaporization.
    const cost = M.latentVaporization[M.WATER]+boil*M.heatCapacity[M.STEAM]-20*M.heatCapacity[M.WATER];
    const t = w.temp[i]+w.tempFraction[i];
    if (w.moisture[i] < 32 || (t-boil)*cap < cost) return;
    for (let d = 0; d < 4; d++) {
      const j = this.neighbor(i,x,(d+2)%4);
      if (j < 0 || w.mat[j] !== M.AIR) continue;
      this.write(j,M.STEAM); this.setTemp(j,boil);
      this.setTemp(i,t-cost/cap); w.moisture[i] -= 32;
      if (air?.enabled) air.steam.phase(j%w.width,Math.floor(j/w.width),1);
      return;
    }
  }
  /** Count a floor tile only after the shared latent-heat solver has actually melted it. */
  meltWitness(i: number) {
    const w = this.w, x = i%w.width, y = Math.floor(i/w.width);
    for (let d=0; d<4; d++) {
      const j = this.neighbor(i,x,d);
      if (j < 0 || w.mat[j] !== M.THERMITE || !(w.flags[j]&M.BURNING)) continue;
      this.events.drilled++;
      this.columnDepth[x] = this.lastMelt[x] === y-1 ? Math.min(255,this.columnDepth[x]+1) : 1;
      this.lastMelt[x] = y;
      physicsObserver(w)?.drilled(this.columnDepth[x]);
      break;
    }
  }
  private heatPacket(i: number,x: number) {
    const w = this.w, p = M.properties[M.THERMITE];
    if (!--w.life[i]) {
      const t = w.temp[i];
      this.write(i,p.burnProducts[i%p.burnProducts.length]); w.temp[i] = t;
      return;
    }
    // Spend one finite fantasy source token, shared between all contacting solid faces.
    // Never remove the target: the existing solver must pay its sensible and latent heat.
    w.temp[i] = 2200;
    let faces = 0;
    for (let d=0; d<4; d++) {
      const j=this.neighbor(i,x,d);
      if (j>=0 && M.properties[w.mat[j]].phase === 'SOLID') faces++;
    }
    if (!faces) return;
    const share = 900*p.combustionEnthalpy/faces;
    for (let d=0; d<4; d++) {
      const j = this.neighbor(i,x,d);
      if (j<0 || M.properties[w.mat[j]].phase !== 'SOLID') continue;
      const t = w.temp[j]+w.tempFraction[j];
      const q = Math.min(share,Math.max(0,2200-t)*M.heatCapacity[w.mat[j]]);
      if (!q) continue;
      const after = t+q/M.heatCapacity[w.mat[j]];
      w.temp[j] = Math.round(after); w.tempFraction[j] = after-w.temp[j];
      this.wake(j);
    }
  }
  cell(i: number, x: number, y: number, tick: number, air?: AtmosphereField) {
    const w = this.w, m = w.mat[i], e = this.events;
    if (m === M.PRISM_CRYSTAL) return;
    if (m === M.THERMITE || m === M.STICKY_TAR) {
      if (w.temp[i] >= M.autoIgnitionTemp[m]) lightFuel(w,i,air);
      if (!(w.flags[i] & M.BURNING)) return;
      this.wake(i);
      if (m === M.THERMITE) { this.heatPacket(i,x); return; }
      if (w.burn[i]) w.burn[i]--;
      else {
        const products = M.properties[m].burnProducts;
        this.write(i,products.includes(M.ASH) ? M.ASH : products[0]);
        if (y && w.mat[i-w.width] === M.AIR) this.write(i-w.width,products[0]);
        return;
      }
      w.temp[i] = Math.max(w.temp[i], 510);
      if (air?.feedVapor(x, y, 0.045, false)) e.tarGas++;
      if (y && tick % 8 === 0 && w.mat[i - w.width] === M.AIR) this.write(i - w.width, M.FIRE);
      return;
    }
    if (m === M.MUD) {
      if (w.temp[i] < M.bakeTemp[m]) { w.life[i] = 0; return; }
      this.wake(i);
      if (w.moisture[i]) { this.dry(i,x,air); return; }
      w.life[i]++;
      if (w.life[i] >= 12) {
        const temp = w.temp[i], fraction = w.tempFraction[i];
        this.write(i,M.CERAMIC); w.temp[i] = temp; w.tempFraction[i] = fraction;
        w.flags[i] |= M.BAKED_MUD;
        e.baked++; physicsObserver(w)?.baked(e.baked);
        return;
      }
    }
    if (m !== M.ETHER) return;
    if (w.flags[i] & M.BURNING) {
      air?.feedVapor(x,y,0.14,true);
      const products = M.properties[m].burnProducts;
      this.write(i,products[0]); w.temp[i] = 150;
      if (y && w.mat[i-w.width] === M.AIR) this.write(i-w.width,products[1]);
      if (air?.vaporFlash(x,y)) e.flashed++;
      return;
    }
    for (let d = 0; d < 4; d++) {
      const j = this.neighbor(i, x, d);
      if (j < 0) continue;
      const b = w.mat[j];
      if (m === M.ETHER && b === M.AIR && w.temp[i] >= 15) {
        this.wake(i);
        if (this.random() < M.properties[m].volatility/36 || w.temp[i] >= M.boilPoint[m]) {
          air?.feedVapor(x, y, 0.14, true);
          this.write(i, M.AIR);
          e.evaporated++;
        }
        return;
      }

    }
  }
}
