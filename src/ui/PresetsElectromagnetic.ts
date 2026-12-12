import type { GridWorld } from '../core/GridWorld';
import {
  AC_COIL, AEROGEL, AIR, BRINE, COPPER, GLASS, GRAPHITE, GROUND, IRON, MAGNET, MERCURY, STONE, VOLTAGE_SRC, WATER,
} from '../core/materials';
import { setElectromagnetism, electromagneticFor } from '../physics/ElectromagneticCoupling';
import { setElectrochemistry } from '../physics/FaradaicChemistry';

export const INDUCTION_LAB = 22, ELECTROCHEMISTRY_LAB = 23;
export const BOILER = { x0: 64, y0: 144, x1: 127, y1: 151 };
export const DRIVE_PERIOD = 48;

function box(w: GridWorld, x: number, y: number, width: number, height: number, mat: number) {
  for (let j = y; j < y + height; j++) for (let i = x; i < x + width; i++) w.set(i, j, mat);
}

/** Recessed instrument bays are inert backing; the benches and housings are real editable matter. */
function gallery(w: GridWorld) {
  for (let y = 0; y < w.height; y++) for (let x = 0; x < w.width; x++) {
    const dx = Math.abs(x % 160 - 80), arc = Math.hypot(dx, Math.min(0, y - 98));
    const rim = arc > 67 && arc < 71 && y < 209;
    const scale = dx % 10 === 0 && y >= 214 && y <= (dx % 40 ? 217 : 222);
    const grid = x % 16 === 0 || y % 16 === 0;
    const shade = arc < 67 && y < 209 ? 33 + (grid ? 8 : 0) : 20 + ((x ^ y) & 3);
    w.bgColorRGBA[y * w.width + x] = scale ? 0xff77afdd : rim ? 0xff68614d
      : (0xff000000 | (shade + 22) << 16 | (shade + 10) << 8 | shade);
  }
  box(w, 12, 200, 456, 9, STONE);
  for (const x of [18, 150, 314, 448]) box(w, x, 209, 12, 61, STONE);
}

export function setPumpDrive(w: GridWorld, drive: number) {
  const em = electromagneticFor(w);
  if (!em) return;
  for (let x = 348; x < 452; x++) em.electric.setVoltage(x, 148, drive);
}

export function seedInduction(w: GridWorld) {
  gallery(w);
  const em = setElectromagnetism(w, true)!;
  // Three instrument bays: induction, free magnetic lines, sealed conducting-liquid slider.
  box(w, 40, 164, 104, 36, STONE);
  box(w, 80, 160, 32, 4, AC_COIL);
  box(w, 48, 152, 96, 8, AEROGEL);
  box(w, 64, 144, 64, 8, IRON);
  box(w, 64, 141, 64, 3, WATER);
  for (const x of [59, 128]) box(w, x, 99, 5, 53, GLASS);
  em.magnetic.coilAmplitude = 6;
  em.magnetic.coilPeriod = DRIVE_PERIOD;
  box(w, 230, 132, 20, 68, GLASS);
  box(w, 228, 120, 24, 12, MAGNET);
  box(w, 344, 153, 112, 47, STONE);
  box(w, 344, 112, 4, 41, GLASS);
  box(w, 452, 112, 4, 41, GLASS);
  box(w, 348, 112, 104, 28, GLASS);
  box(w, 388, 140, 24, 4, MAGNET);
  for (let y = 140; y < 144; y++) for (let x = 388; x < 412; x++) {
    em.magnetic.setPolarization(x, y, 0, 0, -3);
  }
  box(w, 348, 148, 104, 1, VOLTAGE_SRC);
  box(w, 348, 153, 104, 1, GROUND);
  box(w, 384, 149, 32, 4, MERCURY);
  setPumpDrive(w, 36);
}

export function seedElectrochemistry(w: GridWorld) {
  gallery(w);
  const em = setElectromagnetism(w, true)!;
  setElectrochemistry(w, true);
  // Equal water baths share no electrical connection. The middle one is below onset.
  for (const center of [80, 240]) {
    box(w, center - 47, 168, 95, 32, STONE);
    box(w, center - 32, 134, 64, 34, GLASS);
    box(w, center - 17, 112, 35, 56, AEROGEL);
    box(w, center - 13, 112, 27, 56, AIR);
    for (const x of [center - 14, center + 14]) box(w, x, 141, 1, 27, GRAPHITE);
    box(w, center - 13, 158, 27, 10, WATER);
    w.set(center - 14, 141, VOLTAGE_SRC);
    w.set(center + 14, 141, GROUND);
    em.electric.setVoltage(center - 14, 141, center === 80 ? 80 : 1);
  }
  // Passive iron/copper pair with a dry graphite bridge. Erase the bridge to open the loop.
  box(w, 354, 168, 92, 32, STONE);
  box(w, 368, 134, 64, 34, GLASS);
  box(w, 392, 135, 17, 33, AIR);
  box(w, 393, 149, 15, 1, GRAPHITE);
  box(w, 393, 150, 1, 18, IRON);
  box(w, 407, 150, 1, 18, COPPER);
  box(w, 394, 161, 13, 7, BRINE);
}
