// Nearest rank: retain tails (including genuine long stalls), never invent a zero sample.
export function stats(values: number[]) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  const n = sorted.length;
  const q = (p: number) => n ? sorted[Math.ceil(n * p) - 1] : null;
  return {
    count: n, min: sorted[0] ?? null, median: q(.5), mean: n ? sorted.reduce((a, b) => a + b, 0) / n : null,
    max: sorted[n - 1] ?? null, p50: q(.5), p95: q(.95), p99: q(.99),
  };
}
