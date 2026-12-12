import { lightFuel, weatherFuel } from './Combustion';
import { ElementReactions } from './ElementReactions';
import type { AtmosphereField } from '../physics/AtmosphereField';
import * as M from './materials';
import * as R from './reactions';
import { GridWorld } from './GridWorld';
import { DirtyChunkManager } from './DirtyChunkManager';

import { AcidFragments } from './Acid';

const ELECTRIC_RECOVERY = 18;
export class Chemistry {
  liftOil?: (index: number) => boolean;
  humidConductors = false;
  atmosphere?: AtmosphereField;
  onMaterialChange?: (kind: 'iceMelt' | 'woodBreak', x: number, y: number) => void;
  burnX=0;burnY=0;vaporX=0;vaporY=0;
  sparkX = 0; sparkY = 0;
  readonly events = {
    burningCount: 0,
    explosionCount: 0,
    vaporizeCount: 0,
    acidDissolveCount: 0,
    sparkCount: 0,
    condenseCount: 0,
    explosionRadius: 0,
  };
  readonly elements: ElementReactions;
  private etched = 0;
  private seed = 0x8aca739b;
  ambientTemperature = 20;
  ticks = 0;
  changed = false;
  private readonly acid: AcidFragments;
  constructor(
    private w: GridWorld,
    private dirty: DirtyChunkManager,
    private readonly queueBlast: (i: number) => boolean,
  ) {
    this.elements = new ElementReactions(w, (i, m) => this.write(i, m), i => this.wake(i));
    this.acid = new AcidFragments(w, dirty);
  }
  begin(ticks: number) {
    this.ticks = ticks; this.w.observations.beginChemistry(ticks);
    this.changed = false;
    const e = this.events;
    e.burningCount =
      e.explosionCount =
      e.vaporizeCount =
      e.acidDissolveCount =
      e.sparkCount =
      e.condenseCount =
      e.explosionRadius =
        0;
  }
  resetSeed(seed = 0x8aca739b) {
    this.etched = 0; this.w.observations.resetChemistry();
    this.elements.reset(seed);
    this.humidConductors = false;
    this.seed = seed | 0 || 0x8aca739b;
    this.begin(0);
  }
  private roll() {
    let x = this.seed;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.seed = x;
    return x & 255;
  }
  private write(i: number, m: number) {
    const x = i % this.w.width,
      y = (i / this.w.width) | 0;
    if (this.w.mat[i] === M.WOOD && m !== M.WOOD) this.onMaterialChange?.('woodBreak',i%this.w.width,i/this.w.width|0);
    this.w.reactAt(x, y, m, true);
    this.w.flags[i] = M.MOVED;
    this.dirty.touch(x, y);
    this.changed = true;
  }
  private wake(i: number) {
    this.dirty.touch(i % this.w.width, (i / this.w.width) | 0);
  }
  private conductor(m: number) {
    return M.conducts(m);
  }
  energize(i: number, tick: number) {
    if (!this.conductor(this.w.mat[i]) || this.w.flags[i] & M.ELECTRIC) return;
    this.w.flags[i] |= M.ELECTRIC;
    this.w.charge[i] = tick;
    // One fixed-voltage pulse deposits V² G dt in solver energy units, never once per observer.
    const joules=.08*M.electricalConductivity[this.w.mat[i]];
    this.exchangeSensible(i,joules);
    this.w.traceProcess?.(i,0,joules);
    this.w.lightMetaRGBA[i] = ((M.meta(this.w.mat[i]) & 0xff000000) | 0xffc896) >>> 0;
    this.wake(i);
    this.changed = true;
  }
  ignite(i: number) {
    if (!lightFuel(this.w,i,this.atmosphere)) return;
    this.wake(i);
    this.changed = true;
  }
  private across(i: number, j: number) {
    const m = this.w.mat[j];
    if (this.conductor(m)) this.energize(j, this.ticks + 1);
    else if (M.ignition[m]) this.ignite(j);
  }
  private pulse(x: number, y: number, i: number) {
    this.events.sparkCount++;
    this.sparkX = x; this.sparkY = y;
    if (this.humidConductors && M.conductiveLiquid(this.w.mat[i])) {
      for (const dx of [-1, 1]) for (const dy of [-1, 1]) {
        const xx = x + dx, yy = y + dy, j = yy * this.w.width + xx;
        if (xx < 0 || yy < 0 || xx >= this.w.width || yy >= this.w.height) continue;
        if (M.conductiveLiquid(this.w.mat[j]) && M.conductiveLiquid(this.w.mat[y * this.w.width + xx]))
          this.energize(j, this.ticks + 1);
      }
    }
    if (x > 0) this.across(i, i - 1);
    if (x < this.w.width - 1) this.across(i, i + 1);
    if (y > 0) this.across(i, i - this.w.width);
    if (y < this.w.height - 1) this.across(i, i + this.w.width);
  }
  private react(i: number, j: number) {
    const w = this.w, mi = w.mat[i], mj = w.mat[j];
    let code = R.contactIndex(mi,mj);
    if (!code && mi === M.WATER && mj === M.WATER && w.acidStrength[i] !== w.acidStrength[j])
      code = w.acidStrength[i] > w.acidStrength[j] ? R.contactIndex(M.ACID,M.WATER) : R.contactIndex(M.WATER,M.ACID);
    if (!code && mi === M.WATER && w.acidStrength[i]) code = R.contactIndex(M.ACID,mj);
    if (!code && mj === M.WATER && w.acidStrength[j]) code = R.contactIndex(mi,M.ACID);
    if (!code) return;
    const rule = R.reactionRules[Math.abs(code)-1];
    const a = code > 0 ? i : j, b = code > 0 ? j : i;
    if (w.temp[a] < rule.minTempA || w.temp[a] > rule.maxTempA) return;
    if (w.acidStrength[a] < rule.minStrength) return;
    let chance = rule.chance;
    if (rule.kind === R.Contact.Corrode) chance = Math.floor(chance*w.acidStrength[a]/255);
    if (!chance) return;
    if (chance < 255 && this.roll() >= chance) { this.wake(a); this.wake(b); return; }
    switch (rule.kind) {
      case R.Contact.Convert: this.convert(a,b,rule); break;
      case R.Contact.Quench: this.quench(a,b,rule); break;
      case R.Contact.Boilover: this.boilover(a,b,rule); break;
      case R.Contact.Corrode: {
        w.traceProcess?.(a,4,0); w.traceProcess?.(b,4,0);
        const before = (w.temp[a]+w.tempFraction[a])*M.heatCapacity[w.mat[a]]
          +(w.temp[b]+w.tempFraction[b])*M.heatCapacity[w.mat[b]];
        this.write(b,rule.productB); this.write(a,rule.productA);
        const t = (before+rule.enthalpyDelta)/(M.heatCapacity[rule.productA]+M.heatCapacity[rule.productB]);
        this.setTemp(a,t); this.setTemp(b,t);
        this.vaporX=a%w.width;this.vaporY=a/w.width|0;
        this.events.acidDissolveCount++;
        this.etched++; w.observations.etched(this.etched, b);
        if (!w.onStructureCut) this.acid.afterDissolve(b);
        break;
      }
      case R.Contact.Dilute: {
        const delta = Math.trunc((w.acidStrength[a]-w.acidStrength[b])/2);
        if (delta === 0) return;
        w.acidStrength[a] -= delta; w.acidStrength[b] += delta;
        this.wake(a); this.wake(b);
        break;
      }
      case R.Contact.Melt: {
        const heat = rule.enthalpyDelta;
        this.exchangeSensible(a,heat); this.exchangeSensible(b,-heat);
        if (w.temp[a] > M.meltPoint[M.ICE]) this.melt(a);
        break;
      }
      case R.Contact.Ignite: this.exchangeSensible(b,rule.enthalpyDelta); this.ignite(b); break;
      default: this.elements.contact(a,a%w.width,Math.floor(a/w.width),b,rule,this.atmosphere);
    }
  }
  private convert(a: number,b: number,rule: R.ReactionRule) {
    const w=this.w, p=rule.productA, q=rule.productB;
    const ca=M.heatCapacity[w.mat[a]], cb=M.heatCapacity[w.mat[b]];
    const ta=w.temp[a]+w.tempFraction[a], tb=w.temp[b]+w.tempFraction[b];
    const sensible=ca*(ta-20)+cb*(tb-20);
    let heat=rule.enthalpyDelta + w.phaseHeat[a]+w.phaseHeat[b];
    this.write(a,p); this.write(b,q);
    if (rule.heatBath) {
      // Transfer finite reaction energy to one directly touching solvent parcel.
      const above=b-w.width, below=b+w.width, x=b%w.width;
      const k=w.mat[above]===M.WATER ? above : w.mat[below]===M.WATER ? below
        : x && w.mat[b-1]===M.WATER ? b-1 : x+1<w.width && w.mat[b+1]===M.WATER ? b+1 : -1;
      if (k>=0) {
        const offered=heat*.8;
        this.exchangeSensible(k,offered); heat-=offered;
      }
    }
    // Keep the sensible ledger relative to the game reference state, including when capacities change.
    const after=20+(sensible+heat)/(M.heatCapacity[p]+M.heatCapacity[q]);
    this.setTemp(a,after); this.setTemp(b,after);
    if (rule.lightProduct) this.ignite(a);
  }
  private setTemp(i: number,t: number) {
    this.w.temp[i] = Math.round(t);
    this.w.tempFraction[i] = t-this.w.temp[i];
  }
  private quench(lava: number,water: number,rule: R.ReactionRule) {
    const w = this.w;
    const energy = (w.temp[lava]+w.tempFraction[lava])*M.heatCapacity[M.LAVA]+w.phaseHeat[lava]
      + (w.temp[water]+w.tempFraction[water])*M.heatCapacity[M.WATER]+w.phaseHeat[water];
    // Common game enthalpy ledger: sensible energy plus latent cost of the new vapor.
    const {productA:crust,productB:vapor} = rule;
    const sensible = energy+rule.enthalpyDelta;
    const cap = M.heatCapacity[crust], gas = M.heatCapacity[vapor];
    if (sensible < 100*(cap+gas)) return;
    const shell = Math.min(w.temp[lava],sensible/(cap+gas));
    this.write(lava,crust); this.changePhase(water,vapor,rule.pressureDelta);
    this.setTemp(lava,shell); this.setTemp(water,(sensible-shell*cap)/gas);
    w.observations.event('quench', lava, M.LAVA);
  }
  private boilover(oil: number,water: number,rule: R.ReactionRule) {
    const w = this.w, width = w.width;
    // Steam can lift a covering column, but cannot teleport through a closed lid.
    if (water !== oil+width) return;
    const need = Math.max(0,rule.minTempA-w.temp[water]-w.tempFraction[water])*M.heatCapacity[M.WATER]
      - rule.enthalpyDelta-w.phaseHeat[water];
    if ((w.temp[oil]+w.tempFraction[oil]-rule.minTempA)*M.heatCapacity[M.OIL] < need) return;
    this.exchangeSensible(oil,-need);
    this.changePhase(water,rule.productB,rule.pressureDelta); this.setTemp(water,rule.minTempA);
  }
  private liftCover(water: number) {
    const w = this.w, width = w.width, oil = water-width;
    if (oil < 0 || w.mat[oil] !== M.OIL) return;
    let top = oil;
    while (top >= width && oil-top < 6*width && w.mat[top-width] === M.OIL) top -= width;
    if (top >= width && w.mat[top-width] === M.AIR) {
      if (!this.liftOil?.(top)) return;
      this.wake(top); this.wake(top-width);
    }
  }
  private condenseAtCeiling(i: number,j: number) {
    const w = this.w, ceiling = w.mat[j], threshold = M.condensePoint[M.STEAM];
    if (M.properties[ceiling].phase !== 'SOLID' || w.temp[j] >= threshold) return;
    const gasCap = M.heatCapacity[M.STEAM], cap = M.heatCapacity[ceiling];
    const t = w.temp[i]+w.tempFraction[i], wall = w.temp[j]+w.tempFraction[j];
    if (t < wall || t > M.boilPoint[M.WATER]+5) return;
    const debt = w.phaseHeat[i]+(t-threshold)*gasCap;
    const remaining = Math.max(0,M.latentVaporization[M.STEAM]+debt);
    const flux = Math.min(remaining,(threshold-wall)*cap*0.25);
    this.exchangeSensible(j,flux);
    if (remaining-flux > 0.001) {
      w.phaseHeat[i] = debt-flux; this.setTemp(i,threshold); this.wake(i);
    } else {
      this.changePhase(i,M.WATER);
      this.setTemp(i,threshold+Math.min(0,debt+M.latentVaporization[M.STEAM])/M.heatCapacity[M.WATER]);
    }
  }
  private exchangeSensible(i: number, energy: number) {
    const w = this.w;
    const t = w.temp[i] + w.tempFraction[i] + energy / M.heatCapacity[w.mat[i]];
    const whole = Math.round(t);
    w.temp[i] = whole;
    w.tempFraction[i] = t - whole;
    this.wake(i);
  }
  private drainFusionHeat(j: number, need: number) {
    if (need <= 0) return 0;
    const w = this.w;
    const available = Math.max(0, (w.temp[j] + w.tempFraction[j] - 1) * M.heatCapacity[w.mat[j]]);
    const paid = Math.min(available, need);
    if (paid) this.exchangeSensible(j, -paid);
    return need - paid;
  }
  private melt(i: number) {
    const w = this.w,
      x = i % w.width,
      y = (i / w.width) | 0;
    const stored = (w.temp[i] + w.tempFraction[i] - M.meltPoint[M.ICE]) * M.heatCapacity[M.ICE];
    const balance = stored + w.phaseHeat[i] - M.latentFusion[M.ICE];
    let need = Math.max(0, -balance);
    if (x > 0) need = this.drainFusionHeat(i - 1, need);
    if (x + 1 < w.width) need = this.drainFusionHeat(i + 1, need);
    if (y > 0) need = this.drainFusionHeat(i - w.width, need);
    if (y + 1 < w.height) need = this.drainFusionHeat(i + w.width, need);
    if (need > 0.001) {
      w.temp[i] = M.meltPoint[M.ICE];
      w.tempFraction[i] = 0;
      w.phaseHeat[i] = M.latentFusion[M.ICE] - need;
      return;
    }
    this.changePhase(i, M.WATER);
    w.temp[i] = 1;
    this.exchangeSensible(i, Math.max(0, balance));
  }
  private vapor(i: number, amount: number) {
    if (this.atmosphere?.enabled) this.atmosphere.steam.phase(i % this.w.width, Math.floor(i / this.w.width), amount);
  }
  /** Field-driven phase commit; dirty pixels, render metadata, counters and audio use the normal path. */
  changePhase(i: number, target: number, pressure = 1) {
    const previous = this.w.mat[i], p=M.properties[previous];
    if(p.boilTo===target)this.w.traceProcess?.(i,1,0);
    if(p.sublimateTo===target)this.w.traceProcess?.(i,8,0);
    if ((previous === M.STONE && target === M.LAVA) || (previous === M.METAL && target === M.MOLTEN_METAL))
      this.elements.meltWitness(i);
    this.write(i, target);
    if (previous === M.ICE && target === M.WATER)
      this.onMaterialChange?.('iceMelt',i%this.w.width,i/this.w.width|0);
    if (previous === M.WATER && target === M.STEAM) {
      this.vaporX=i%this.w.width;this.vaporY=i/this.w.width|0;
      this.events.vaporizeCount++;
      this.vapor(i,pressure); this.liftCover(i);
    }
    if (previous === M.STEAM && target === M.WATER) {
      this.w.observations.event('condensation', i, M.STEAM);
      this.events.condenseCount++;
      this.vapor(i,-1);
    }
  }
  cell(x: number, y: number) {
    const i = y * this.w.width + x,
      w = this.w;
    let m = w.mat[i];
    if (w.flags[i] & M.MOVED) return;
    if ((m === M.FIRE || m === M.SPARK || (w.flags[i] & M.ELECTRIC)) && this.atmosphere?.vaporFlash(x, y)) {
      this.elements.events.flashed++;
      this.changed = true;
    }
    if (weatherFuel(w,i)) { this.changed = true; this.wake(i); }
    if (m === M.COLD_NITROGEN || m === M.CARBON_DIOXIDE) this.atmosphere?.displace(x,y);
    if ((m === M.FIRE || M.properties[m].oxygenDemand && !M.properties[m].selfOxidizing) &&
        this.atmosphere?.react(x,y,i)) {
      this.changed = true;
      return;
    }
    if (m === M.ICE && w.temp[i] > M.meltPoint[M.ICE]) {
      this.melt(i);
      return;
    }
    if (x < this.w.width - 1) {
      if (!(w.flags[i + 1] & M.MOVED)) this.react(i, i + 1);
    }
    if (!(w.flags[i] & M.MOVED) && y < this.w.height - 1) {
      if (!(w.flags[i + this.w.width] & M.MOVED)) this.react(i, i + this.w.width);
    }
    if (w.flags[i] & M.MOVED) return;
    m = w.mat[i];
    if (w.flags[i] & M.ELECTRIC) {
      const age = this.ticks - w.charge[i];
      if (age === 0) this.pulse(x, y, i);
      if (age >= ELECTRIC_RECOVERY) {
        w.flags[i] &= ~M.ELECTRIC;
        w.charge[i] = 0;
        w.lightMetaRGBA[i] = M.meta(m);
        this.changed = true;
      } else this.wake(i);
    }
    if (R.elementActivity[m]) {
      this.elements.cell(i,x,y,this.ticks,this.atmosphere);
      return;
    }
    const t = w.temp[i];
    if (t >= M.autoIgnitionTemp[m]) this.ignite(i);
    if (w.flags[i] & M.BURNING && m === M.GUNPOWDER) {
      this.burnX=x;this.burnY=y;this.events.burningCount++;
      if (w.burn[i]) w.burn[i]--;
      if (!w.burn[i]) this.queueBlast(i);
      this.wake(i);
      return;
    }
    if (w.flags[i] & M.BURNING) {
      this.burnX=x;this.burnY=y;this.events.burningCount++;
      w.temp[i] = Math.max(t, Math.round(450+60*M.properties[m].combustionEnthalpy));
      if (y > 0 && w.mat[i - this.w.width] === M.AIR && this.roll() < 190)
        this.write(i - this.w.width, this.roll() < 145 ? M.FIRE : M.properties[m].flameFume);
      if (x > 0 && this.roll() < 100) this.ignite(i - 1);
      if (x < this.w.width - 1 && this.roll() < 100) this.ignite(i + 1);
      if (y > 0 && this.roll() < 82) this.ignite(i - this.w.width);
      if (y < this.w.height - 1 && this.roll() < 70) this.ignite(i + this.w.width);
      if (w.burn[i] > 0) w.burn[i]--;
      if (!w.burn[i]) {
        const products = M.properties[m].burnProducts;
        const residue = products.includes(M.ASH) ? M.ASH : products[0] ?? M.SMOKE;
        const pulse=M.properties[m].flashPulse;
        if (pulse && m === M.HYDROGEN) this.w.observations.combustionFlash(i, m);
        this.write(i,residue);
        if (pulse && this.atmosphere?.enabled) this.atmosphere.quenchPulse(x,y,pulse);
        if (y && products.length > 1 && w.mat[i-w.width] === M.AIR)
          this.write(i-w.width,products[0] === residue ? products[1] : products[0]);
        return;
      }
      this.wake(i);
    }
    if (m === M.SPARK && w.life[i] === M.aging[m]) this.pulse(x, y, i);
    // Steam is real water inventory. Surface nucleation may transfer heat to a cold
    // solid, never create/delete a parcel or spend the same latent credit twice.
    if (m === M.STEAM) {
      if (y > 0) this.condenseAtCeiling(i,i-w.width);
      return;
    }
    if (M.aging[m]) {
      if (!w.life[i] || --w.life[i] === 0) {
        this.write(i, m === M.FIRE ? M.SMOKE : M.AIR);
        return;
      }
      this.wake(i);
    }
  }
}
