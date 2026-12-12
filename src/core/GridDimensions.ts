/** Coordinates fit DirtyChunkManager's Int16 extrema; cap products before
 * allocating all state lanes (overflow-safe, predictable failures). */
export function checkDimensions(w: number, h: number) {
  if (
    !Number.isSafeInteger(w) ||
    !Number.isSafeInteger(h) ||
    w < 1 ||
    h < 1 ||
    w > 32767 ||
    h > 32767 ||
    w * h > 4194304
  )
    throw new RangeError('Invalid world dimensions');
}
