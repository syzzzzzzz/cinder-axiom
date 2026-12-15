import { coefficients } from '../core/WorldModifiers';
import type { SimulationEngine } from '../core/SimulationEngine';
import {
  AIR,
  WATER,
  STEAM,
  OIL,
  ACID,
  ACID_GAS,
  LAVA,
  FIRE,
  SPARK,
  CRYO_GEL,
  STICKY_TAR,
  THERMITE,
  BURNING,
  ELECTRIC,
} from '../core/materials';

const sat = (n: number) => Math.max(0, Math.min(100, n));
/** Stain levels use percentage points. Coordinates are the body's top-left corner. */
export class StainComponent {
  brittleTicks = 0;
  tarTicks = 0;
  get movementScale() {
    return this.tarTicks > 0 ? 0.45 : 1;
  }
  /** Scale once at the target damage boundary, never per contact cell or per ray sample. */
  physicalScale(source: string, projectile?: string) {
    if (this.brittleTicks <= 0) return 1;
    switch (source) {
      case '环境爆燃': case '环境落石': case '环境碎片': case '环境断链':
      case '高速碎晶': case '冰屑': case '石炮塔': case '火药甲虫':
        return 2;
      default: return (projectile ?? source) === 'FIREBALL' ? 2 : 1;
    }
  }
  wet = 0;
  oiled = 0;
  corroded = 0;
  burning = 0;
  damage = 0;
  damageSource = '';
  stunTicks = 0;
  coolantContact = false;
  waterFraction = 0;
  jetOilFire = false;
  private clock = 0;
  private shockDelay = 0;
  reset() {
    this.coolantContact = false;
    this.brittleTicks = this.tarTicks = 0;
    this.jetOilFire = false;
    this.wet =
      this.oiled =
      this.corroded =
      this.burning =
      this.damage =
      this.stunTicks =
      this.waterFraction =
      this.clock =
      this.shockDelay =
        0;
    this.damageSource = '';
  }
  private emit(sim: SimulationEngine, x: number, y: number, m: number) {
    if (
      x >= 0 &&
      x < sim.world.width &&
      y >= 0 &&
      y < sim.world.height &&
      sim.world.mat[y * sim.world.width + x] === AIR
    )
      sim.brush(x, y, 0, m);
  }
  step(
    sim: SimulationEngine,
    x: number,
    y: number,
    width: number,
    height: number,
    moving: boolean,
    jet: boolean,
  ) {
    this.clock++;
    if (this.brittleTicks > 0) this.brittleTicks--;
    if (this.tarTicks > 0) this.tarTicks--;
    this.damage = 0;
    this.damageSource = '';
    if (this.shockDelay > 0) this.shockDelay--;
    if (this.stunTicks > 0) this.stunTicks--;
    const x0 = Math.max(0, Math.floor(x)),
      x1 = Math.min(sim.world.width - 1, Math.ceil(x + width) - 1);
    const y0 = Math.max(0, Math.floor(y)),
      y1 = Math.min(sim.world.height - 1, Math.ceil(y + height) - 1),
      foot = Math.min(sim.world.height - 1, y1 + 1);
    let water = 0,
      steam = 0,
      oil = 0,
      acid = 0,
      fire = false,
      hot = false,
      thermite = false,
      shock = false,
      lava = false,
      wash = false;
    const { mat, flags, temp } = sim.world;
    this.coolantContact = false;
    for (let j = y0; j <= foot; j++)
      for (let k = x0; k <= x1; k++) {
        const i = j * sim.world.width + k,
          m = mat[i],
          f = flags[i];
        if (m === CRYO_GEL || m === WATER) this.coolantContact = true;
        if (m === CRYO_GEL || temp[i] < -40) this.brittleTicks = 270;
        if (m === STICKY_TAR) this.tarTicks = 210;
        if (m === WATER) {
          wash = true;
          if (j <= y1) water++;
        } else if (m === STEAM) steam++;
        else if (m === OIL) oil++;
        else if (m === ACID || m === ACID_GAS) acid++;
        if (m === LAVA) lava = true;
        if (m === THERMITE && (f & BURNING) !== 0) thermite = true;
        if (m === FIRE || m === LAVA || (f & BURNING) !== 0) fire = true;
        if (temp[i] >= 185) hot = true;
        if (m === SPARK || (f & ELECTRIC) !== 0) shock = true;
      }
    this.waterFraction = water / Math.max(1, (x1 - x0 + 1) * (y1 - y0 + 1));
    this.wet = sat(this.wet + (wash ? 2 + this.waterFraction * 8 : steam ? 1 : -0.08));
    const rinse = wash ? 3 + this.waterFraction * 5 : steam ? 1 : 0;
    this.oiled = sat(this.oiled + (oil ? 6 : -0.025) - rinse);
    this.corroded = sat(this.corroded + (acid ? 8 : -0.15) - rinse * 1.5);
    if (this.burning <= 0)
      this.jetOilFire = this.wet <= 20 && this.oiled > 0 && jet && !fire && !hot && !shock;
    if (this.wet > 20) {
      this.burning = 0;
      this.jetOilFire = false;
    } else if (fire || (this.oiled > 0 && (hot || jet || shock)))
      this.burning = sat(Math.max(this.burning, 30) + (this.oiled > 0 ? 5 : 1));
    else this.burning = sat(this.burning - 0.65);
    if (this.burning > 0) {
      this.oiled = sat(this.oiled - 0.5);
      if (this.clock % 20 === 0) {
        this.damage += 2 * coefficients(sim.world).flame;
        this.damageSource = thermite ? '环境铝热剂' : '火焰';
      }
    }
    if (this.corroded > 0 && this.clock % 30 === 0) {
      this.damage += 2;
      this.damageSource = '腐蚀';
    }
    if (lava && this.clock % 15 === 0) {
      this.damage += 6;
      this.damageSource = '熔岩';
    }
    if (shock && !this.shockDelay) {
      const soaked = this.wet > 20;
      this.damage += soaked ? 8 : 4;
      this.damageSource = '电击';
      if (soaked) this.stunTicks = 30;
      this.shockDelay = 45;
    }
    const cx = Math.floor(x + width / 2),
      fy = Math.ceil(y + height),
      edge = this.clock % 2 ? x0 - 1 : x1 + 1;
    if (this.corroded > 0 && this.clock % 43 === 0) this.emit(sim, cx, fy, ACID);
    if (this.wet > 20 && moving && this.clock % 23 === 0) this.emit(sim, edge, fy, WATER);
    if (this.burning > 0 && this.clock % 11 === 0) this.emit(sim, edge, y0 - 1, FIRE);
  }
}
