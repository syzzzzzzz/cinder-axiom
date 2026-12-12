import type { GridWorld } from '../core/GridWorld';
import { isStructuralMaterial } from './StructureWork';

/**
 * A local beam model, not a global stability scan. Only free-ended slabs whose underside
 * lost a supporting pixel are considered. A pier at each end is a bridge, not a cantilever.
 */
export function cantilever(w: GridWorld, cutX: number, cutY: number, out: Int32Array) {
  const width = w.width, mat = w.mat, y = cutY - 1;
  if (y < 1 || cutY >= w.height || cutX < 1 || cutX >= width - 1) return 0;
  const row = y * width;
  if (isStructuralMaterial(mat[cutY * width + cutX]) || !isStructuralMaterial(mat[row + cutX])) return 0;
  let left = cutX, right = cutX;
  while (left > 0 && cutX-left < 96 && isStructuralMaterial(mat[row+left-1]) &&
    !isStructuralMaterial(mat[row+width+left-1])) left--;
  while (right+1 < width && right-cutX < 96 && isStructuralMaterial(mat[row+right+1]) &&
    !isStructuralMaterial(mat[row+width+right+1])) right++;
  const span = right - left + 1;
  if (span < 16 || span > 95 || left < 1 || right >= width-1) return 0;
  const leftPier = isStructuralMaterial(mat[row+left-1]) && isStructuralMaterial(mat[row+width+left-1]);
  const rightPier = isStructuralMaterial(mat[row+right+1]) && isStructuralMaterial(mat[row+width+right+1]);
  if (leftPier === rightPier) return 0;
  const tip = leftPier ? right : left, beyond = leftPier ? tip+1 : tip-1;
  let count = 0, maxThickness = 0;
  for (let x = left; x <= right; x++) {
    let h = 0;
    while (h < 17 && y-h >= 0 && isStructuralMaterial(mat[(y-h)*width+x])) {
      if (w.isBedrock(x,y-h) || (x === tip && isStructuralMaterial(mat[(y-h)*width+beyond]))) return 0;
      out[count++] = (y-h)*width+x; h++;
    }
    if (h > 16 || h > y || count >= out.length) return 0;
    maxThickness = Math.max(maxThickness,h);
  }
  // Slenderness is a bounded proxy for bending moment versus section modulus.
  return span >= maxThickness * 4 && count >= 24 ? count : 0;
}
