import type { ElectromagneticCoupling } from '../physics/ElectromagneticCoupling';
import type { ProbeRing } from './ProbeRing';

function faceX(e: ElectromagneticCoupling, x: number, y: number) {
  return e.currentX(x,y) + e.eddyX(x,y);
}
function faceY(e: ElectromagneticCoupling, x: number, y: number) {
  return e.currentY(x,y) + e.eddyY(x,y);
}

export function fieldPoint(e: ElectromagneticCoupling, r: ProbeRing) {
  const x = r.x, y = r.y, b = e.magnetic;
  const bx = b.magneticX(x,y), by = b.magneticY(x,y), bz = b.magneticZ(x,y);
  const jx = (faceX(e,x,y) + faceX(e,x-1,y)) * .5;
  const jy = (faceY(e,x,y) + faceY(e,x,y-1)) * .5;
  r.put('voltage',e.electric.voltageAt(x,y));
  r.put('currentDensity',Math.sqrt(jx*jx + jy*jy));
  r.put('magneticX',bx); r.put('magneticY',by); r.put('magneticZ',bz);
  r.put('magneticMagnitude',Math.sqrt(bx*bx + by*by + bz*bz));
  r.put('eddyHeat',b.heatAt(x,y) * 60);
  r.put('electricHeat',e.electric.heatAt(x,y) * 60);
}

/**
 * Walk the dual grid, joining cell bottom-right corners. Every step crosses one face.
 * Integer midpoint ties are canonical under reversal; no interpolation across insulators.
 */
export function sectionCurrent(e: ElectromagneticCoupling, r: ProbeRing) {
  const dx = r.x1-r.x, dy = r.y1-r.y;
  let sum = 0;
  if (dy) for (let y = Math.min(r.y,r.y1)+1; y <= Math.max(r.y,r.y1); y++) {
    const x = Math.floor(r.x + .5 + (y-r.y-.5)*dx/dy);
    sum += Math.sign(dy)*faceX(e,x,y);
  }
  if (dx) for (let x = Math.min(r.x,r.x1)+1; x <= Math.max(r.x,r.x1); x++) {
    const y = Math.floor(r.y + .5 + (x-r.x-.5)*dy/dx);
    sum -= Math.sign(dx)*faceY(e,x,y);
  }
  return sum;
}
