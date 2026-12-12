/** Camera-relative texel coordinates: +X right, +Y down, centres at half-integers. */
export interface CascadeLevel {
  index: number;
  spacing: number;
  rays: number;
  probesX: number;
  probesY: number;
  directionSide: number;
  tMin: number;
  tMax: number;
}

/** All levels have equal atlas area: each coarser grid trades 4 probes for 4 directions. */
export function createRadianceLayout(width: number, height: number) {
  if (![width, height].every(n => Number.isSafeInteger(n) && n > 0)) {
    throw new RangeError('Radiance viewport dimensions must be positive integers');
  }
  const atlasWidth = 32 * Math.ceil(width / 32);
  const atlasHeight = 32 * Math.ceil(height / 32);
  const levels: CascadeLevel[] = [];
  let tMin = 0;
  for (let index = 0; index < 5; index++) {
    const spacing = 2 << index;
    const tMax = tMin + 2 * 4 ** index;
    levels.push({
      index, spacing, rays: spacing * spacing, directionSide: spacing,
      probesX: atlasWidth / spacing, probesY: atlasHeight / spacing, tMin, tMax,
    });
    tMin = tMax;
  }
  return { width, height, atlasWidth, atlasHeight, levels };
}
