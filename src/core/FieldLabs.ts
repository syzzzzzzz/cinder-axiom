import type { GridWorld } from './GridWorld';
import { AIR, CRYSTAL, FIRE, GUNPOWDER, ICE, LAVA, METAL, SMOKE, STONE, WATER } from './materials';

export const THERMAL_LAB = 10;
export const AIRFLOW_LAB = 11;

function block(world: GridWorld, x: number, y: number, w: number, h: number, material: number) {
  for (let j = y; j < y + h; j++) {
    for (let i = x; i < x + w; i++) world.set(i, j, material);
  }
}

// This backing contains no foreground material, emitters, or data for either solver.
function backing(w: GridWorld, low: number, high: number) {
  for (let y = 16; y < 251; y++) {
    for (let x = 25; x < 455; x++) {
      const seam = y % 16 === 0 || (x + (y & 16 ? 12 : 0)) % 24 === 0;
      const frame = x < 30 || x > 449 || y < 21 || y > 245;
      const bracket = (x === 45 || x === 434) && y > 32 && y < 230;
      w.bgColorRGBA[y * w.width + x] = frame || bracket ? high : seam ? 0xff211916 : low;
    }
  }
}

function thermalLab(w: GridWorld) {
  backing(w, 0xff302521, 0xff574636);
  // Three sealed sample chambers share the same intact ten-pixel test wall.
  // Real lava only contacts the left face. No timer or virtual heater is needed.
  block(w, 230, 34, 10, 200, METAL);
  const samples = [ICE, WATER, GUNPOWDER];
  for (let row = 0; row < 3; row++) {
    const y = 34 + row * 70;
    block(w, 92, y, 138, 5, STONE);
    block(w, 92, y + 52, 138, 8, STONE);
    block(w, 92, y, 6, 60, STONE);
    block(w, 98, y + 9, 132, 43, LAVA);
    block(w, 240, y, 143, 5, CRYSTAL);
    block(w, 240, y + 52, 143, 8, STONE);
    block(w, 378, y + 5, 5, 47, CRYSTAL);
    // A raised glass sill keeps water/powder against the test face.
    block(w, 263, y + 29, 4, 23, CRYSTAL);
    block(w, 240, y + 38, row === 2 ? 6 : 23, 14, samples[row]);
    for (let n = 0; n <= row; n++) {
      for (let yy = y + 21; yy < y + 32; yy++) {
        w.bgColorRGBA[yy * w.width + 399 + n * 4] = 0xff858278;
      }
    }
  }
}

/** Add physical smoke to the left test section; used on initial fill and manual repeat. */
export function fillFlowTracers(w: GridWorld) {
  for (let band = 0; band < 4; band++) {
    const left = 132 + band * 3;
    const top = 114 + band * 13;
    for (let y = top; y < top + 5; y++) {
      for (let x = left; x < left + 9; x++) {
        const material = w.mat[y * w.width + x];
        if (material === AIR || material === SMOKE) w.set(x, y, SMOKE);
      }
    }
  }
}

function airflowLab(w: GridWorld) {
  backing(w, 0xff332a1c, 0xff655135);
  block(w, 52, 51, 374, 8, STONE);
  block(w, 52, 209, 374, 9, STONE);
  block(w, 52, 59, 6, 150, CRYSTAL);
  // Alternate a hanging and a floor-mounted baffle, leaving a genuine S-shaped free path.
  block(w, 184, 58, 8, 67, STONE);
  block(w, 180, 120, 16, 5, METAL);
  block(w, 288, 150, 8, 60, STONE);
  block(w, 284, 146, 16, 6, METAL);
  block(w, 58, 192, 72, 17, LAVA);
  block(w, 128, 185, 5, 24, STONE);
  block(w, 72, 185, 26, 7, FIRE);
  fillFlowTracers(w);
}

/** Deterministic 480×270 fixtures, in world pixels. No solver-specific exceptions. */
export function seedFieldLab(w: GridWorld, preset: number) {
  if (preset === THERMAL_LAB) thermalLab(w);
  else if (preset === AIRFLOW_LAB) airflowLab(w);
}
