const recordKey = 'mininoita.records.v1';
export function readRunRecords() {
  let bestAbyssDepth = 0,
    cleanWins = 0;
  try {
    const obj = JSON.parse(globalThis.localStorage?.getItem(recordKey) || '{}');
    if (Number.isSafeInteger(obj.bestAbyssDepth) && obj.bestAbyssDepth >= 5)
      bestAbyssDepth = obj.bestAbyssDepth;
    if (Number.isSafeInteger(obj.cleanWins) && obj.cleanWins >= 0) cleanWins = obj.cleanWins;
  } catch {
    /* Storage may be unavailable or contain a legacy/corrupt value. */
  }
  return { bestAbyssDepth, cleanWins };
}
export function record(depth: number, win = false) {
  if (depth < 5 && !win) return;
  const r = readRunRecords();
  if (!win && depth <= r.bestAbyssDepth) return;
  if (depth >= 5) r.bestAbyssDepth = Math.max(depth, r.bestAbyssDepth);
  if (win) r.cleanWins++;
  try {
    globalThis.localStorage?.setItem(recordKey, JSON.stringify(r));
    if (win) globalThis.localStorage?.setItem('mininoita.achievement.alchemy-core', '1');
  } catch {
    /* Optional local save. */
  }
}
