/** Pitch in MIDI semitones; negative degrees correctly wrap to the previous octave. */
export const SCALES = {
  D_DORIAN: [50, 52, 53, 55, 57, 59, 60],
  D_MINOR: [50, 52, 53, 55, 57, 58, 60],
  D_PHRYGIAN: [50, 51, 53, 55, 57, 58, 60],
  E_MINOR: [52, 54, 55, 57, 59, 60, 62],
  FSHARP_PHRYGIAN: [54, 55, 57, 59, 61, 62, 64],
  C_PHRYGIAN: [48, 49, 51, 53, 55, 56, 58],
  A_AEOLIAN: [45, 47, 48, 50, 52, 53, 55],
  WARM_LYDIAN: [54, 56, 58, 60, 61, 63, 65],
} as const;
export type ScaleId = keyof typeof SCALES;
export const midiToHz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
export function pitch(key: ScaleId, degree: number) {
  return SCALES[key][((degree % 7) + 7) % 7] + 12 * Math.floor(degree / 7);
}
export function euclidean(steps: number, pulses: number, rotation = 0): boolean[] {
  steps = Math.max(1, Math.floor(steps));
  pulses = Math.min(steps, Math.max(0, Math.floor(pulses)));
  return Array.from(
    { length: steps },
    (_, i) => (((((i - rotation) % steps) + steps) % steps) * pulses) % steps < pulses,
  );
}
/** Degree transitions depend on present degree: resolve leading tones, turn back near range limits. */
export function markovStep(previous: number, rng: () => number): number {
  const options = [-4, -3, -2, -1, 0, 1, 2, 3, 4]
    .map((d, i) => ({
      n: previous + d,
      w: [2, 3, 3, 12, 2, 13, 3, 3, 2][i] * (previous % 7 === 6 && d === 1 ? 3 : 1),
    }))
    .filter((o) => o.n >= -2 && o.n <= 10);
  let n = rng() * options.reduce((a, b) => a + b.w, 0);
  for (const o of options) {
    n -= o.w;
    if (n < 0) return o.n;
  }
  return previous;
}
export function randomStream(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
