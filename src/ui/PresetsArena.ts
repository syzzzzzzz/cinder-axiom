import type { GridWorld } from '../core/GridWorld';
import type { SimulationEngine } from '../core/SimulationEngine';
import type { LightField } from '../render/LightField';
import { AIR, STONE, CRYSTAL, METAL, LAVA, WATER, OIL, FIRE, ICE, GUNPOWDER } from '../core/materials';
import { Wands } from '../gameplay/Wands';

const pigment = (r: number, g: number, b: number) => (0xff000000 | (b << 16) | (g << 8) | r) >>> 0;
const bowls = [[56, 126], [168, 112], [308, 112], [422, 126]];
const jets = new WeakMap<GridWorld, { wand: Wands; force: boolean; age: number }>();
function commission(w: GridWorld) {
  const wand = new Wands();
  wand.configure(0, 'FLAME_TRAIL', 'FIREBALL');
  Object.assign(wand.slots[0], { spread: 0, manaRegen: 160, castDelay: 6, rechargeTime: 2 });
  jets.set(w, { wand, force: false, age: 0 });
}
function rect(w: GridWorld, x: number, y: number, width: number, height: number, m: number) {
  for (let j = y; j < y + height; j++) for (let i = x; i < x + width; i++) w.set(i, j, m);
}
// Intersect two offset circles to obtain a pointed, not semicircular, lancet.
function vault(dx: number, span: number, spring: number) {
  const r = span * 1.45;
  return spring - Math.sqrt(Math.max(0, r * r - (Math.abs(dx) + r - span) ** 2));
}
function nave(w: GridWorld, x: number, y: number) {
  const bay = Math.floor(x / 80), dx = (x % 80) - 40;
  const mortar = y % 7 === 0 || (x + ((y / 7) | 0) % 2 * 9) % 18 === 0;
  const grain = ((x * 7 + y * 3) % 5) - 2;
  let l = (mortar ? -5 : 0) + grain;
  let r = 31, g = 31, b = 49;
  const arch = vault(dx, 38, 111);
  if (Math.abs(dx) > 34 || Math.abs(y - arch) < 5) l += 15;
  if (Math.abs(y - arch - 5) < 2 || Math.abs(dx) === 32) l -= 10;
  const glass = y >= vault(dx, 20, 87) && y < 119 && Math.abs(dx) < 20;
  if (glass) {
    const lead = Math.abs(dx) % 9 === 0 || (y + Math.abs(dx)) % 19 < 2 || y === 94;
    const ruby = ((Math.floor((y + dx) / 18) + bay) & 3) === 0;
    r = lead ? 27 : ruby ? 117 : 59;
    g = lead ? 37 : ruby ? 49 : 99;
    b = lead ? 48 : ruby ? 75 : 140;
  }
  if (y > 152 && y < 205) {
    const d = (x % 32) - 16;
    if (Math.abs(d) > 12 || y < vault(d, 14, 177)) l += 10;
  }
  w.bgColorRGBA[y * w.width + x] = pigment(r + l, g + l, b + l);
}
function masonry(w: GridWorld, x: number, y: number, hi: number) {
  w.set(x, y, STONE);
  const row = Math.floor(y / 6);
  const col = Math.floor((x + (row & 1) * 7) / 14);
  const mortar = y % 6 === 0 || (x + (row & 1) * 7) % 14 === 0;
  const v = (mortar ? -13 : (row * 17 + col * 13) % 9) + hi;
  w.colorRGBA[y * w.width + x] = pigment(57 + v, 62 + v, 82 + v);
}
export function seedCathedralShowcase(w: GridWorld) {
  w.clear();
  commission(w);
  for (let y = 0; y < w.height; y++) for (let x = 0; x < w.width; x++) {
    nave(w, x, y);
    const bay = Math.min(2, Math.floor(x / 160));
    const dx = Math.abs((x % 160) - 80), arch = vault(dx, 78, 113);
    const pier = [6, 10, 8][bay] + (y >= 206 && y < 219 ? (y - 205) >> 1 : 0);
    if (y < 5 || y > 250 || dx > 80 - pier || (y >= arch - 7 && y <= arch)) {
      masonry(w, x, y, dx === 80 - pier + 1 || Math.abs(y - arch + 6) < 1 ? 19 : 0);
    }
    if (y >= 216 && y < 224 && Math.abs(x % 160 - 80) < 53) masonry(w, x, y, y < 218 ? 17 : 0);
    if (y >= 235 && y <= 250 && dx <= 80 - pier) w.set(x, y, LAVA);
    // Faceted, naturally transmissive crystals, asymmetric to distinguish source vs occluder.
    for (const cx of [94, 252, 371]) {
      const sy = cx === 252 ? 151 : 169;
      if (y < sy || y >= 216) continue;
      const offset = x - cx, thick = Math.min(8, (y - sy) * 0.43, (220 - y) * 0.52);
      if (Math.abs(offset) <= thick) {
        w.set(x, y, CRYSTAL);
        w.colorRGBA[y * w.width + x] = offset < -2 ? pigment(134, 172, 194) : pigment(88, 108, 152);
      }
    }
  }
  for (const [cx, cy] of bowls) {
    for (let y = 5; y < cy; y++) {
      const x = cx + ((y >> 1) & 1);
      w.bgColorRGBA[y * w.width + x] = pigment(86, 72, 71);
    }
    for (let n = 0; n < 4; n++) rect(w, cx - 7 + n, cy + n, 15 - 2 * n, 1, METAL);
    rect(w, cx - 2, cy - 3, 5, 3, FIRE);
  }
  // Two raised basalt spillways feed the recessed molten river.
  for (const x of [112, 383]) {
    rect(w, x - 10, 184, 16, 4, STONE);
    rect(w, x - 7, 181, 16, 3, LAVA);
  }
}
export function seedStressShowcase(w: GridWorld) {
  w.clear();
  commission(w);
  // Interleaved unstable liquid bands + open headspace and narrow voids for fluid movement.
  for (let y = 0; y < w.height; y++) for (let x = 0; x < w.width; x++) {
    if (y === w.height - 1 || x < 2 || x >= w.width - 2) w.set(x, y, STONE);
    else if (y >= 23 + Math.floor(3 * Math.sin(x / 26))) {
      if ((x % 79 < 4) && (y % 57 > 13)) continue;
      const fold = Math.floor(8 * Math.sin(x / 32));
      w.set(x, y, (Math.floor((y + fold) / 28) & 1) ? WATER : OIL);
    }
  }
  for (const x of [85, 203, 344]) {
    rect(w, x, 61, 3, 138, ICE);
    rect(w, x + 8, 91, 3, 122, ICE);
    rect(w, x + 16, 154, 5, 65, ICE);
  }
  for (const x of [58, 162, 288, 408]) {
    const y = 9 + (x % 7);
    rect(w, x, y, 12, 74, GUNPOWDER);
    rect(w, x - 4, y + 74, 20, 3, STONE);
  }
}
export function pulseArenaShowcase(sim: SimulationEngine, id: number) {
  const rig = jets.get(sim.world);
  if (rig && (id === 14 || id === 15)) rig.force = true;
}
export function stepArenaShowcase(sim: SimulationEngine, id: number, age: number) {
  const w = sim.world, rig = jets.get(w);
  if (!rig || (id !== 14 && id !== 15)) return;
  rig.age = age;
  const cathedral = id === 14, cadence = cathedral ? 75 : 18;
  const fire = rig.force || age % cadence <= 1;
  rig.force = false;
  const turn = Math.floor(age / cadence);
  const x = cathedral ? [23, 179, 347][turn % 3] : [13, 105, 233, 368][turn % 4];
  const y = cathedral ? 148 : 6;
  rig.wand.step(sim, x, y, x + 90, y + (cathedral ? -12 : 16), fire);
  if (!cathedral) return;
  if (age % 5 === 0) for (const [cx, cy] of bowls) {
    if (w.mat[cy * w.width + cx] !== METAL) continue;
    const fx = cx + (Math.floor(age / 5) % 5) - 2, fy = cy - 1;
    if (w.mat[fy * w.width + fx] === AIR) w.set(fx, fy, FIRE);
    sim.dirty.paint(fx, fy);
  }
  if (age % 7 === 0) for (const xx of [118, 389]) {
    if (w.mat[183 * w.width + xx] === AIR) {
      w.set(xx, 183, LAVA);
      sim.dirty.paint(xx, 183);
    }
  }
}
export function lightArenaShowcase(field: LightField, sim: SimulationEngine, id: number) {
  const rig = jets.get(sim.world);
  if (!rig || (id !== 14 && id !== 15)) return;
  if (id === 14) for (const [x, y] of bowls) {
    if (sim.world.mat[y * sim.world.width + x] === METAL) {
      field.point(x, y - 4, 241, 116 + Math.round(7 * Math.sin(rig.age * 0.17 + x)), 44, 67);
    }
  }
  rig.wand.forEachGlow((x, y, r, g, b) => field.emit(x, y, r, g, b));
}
