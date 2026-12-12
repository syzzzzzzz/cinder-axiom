// Display-referred incandescence in game units, not an absolute radiance calibration.
// Hot skins and liquids use the same temperature curve; neither opacity nor pigment is changed.
export function thermalEmissionRGB(temperature: number) {
  const u = Math.max(0, Math.min(1, (temperature - 525) / 575));
  const red = u * u * (3 - 2 * u);
  const hot = Math.max(0, Math.min(1, (temperature - 1100) / 700));
  const warm = Math.max(0, Math.min(1, (temperature - 675) / 425));
  const g = warm * warm * (3 - 2 * warm);
  return Math.round(red * 255) | (Math.round(g * (100 + 112 * hot)) << 8) |
    (Math.round(g * (18 + 105 * hot * hot)) << 16);
}
