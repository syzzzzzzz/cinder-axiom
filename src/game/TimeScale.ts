/** A camera speed changes how often the fixed solver ticks, never its physical step size. */
export const TIME_SCALES = [0.05, 0.1, 0.25, 1] as const;
export type TimeScale = typeof TIME_SCALES[number];

export function checkedTimeScale(value: number): TimeScale {
  const found = TIME_SCALES.find(scale => scale === value);
  if (found === undefined) throw new RangeError('时间倍率只支持 0.05、0.1、0.25、1。');
  return found;
}

export function adjacentTimeScale(value: TimeScale, direction: -1 | 1): TimeScale {
  return TIME_SCALES[Math.max(0, Math.min(TIME_SCALES.length - 1, TIME_SCALES.indexOf(value) + direction))];
}

export function cameraShortcut(code: string, repeat: boolean) {
  if (code === 'BracketLeft') return repeat ? 'ignore' : 'slower';
  if (code === 'BracketRight') return repeat ? 'ignore' : 'faster';
  if (code === 'Period' || code === 'NumpadDecimal' || code === 'KeyN') return repeat ? 'ignore' : 'step';
  return null;
}
