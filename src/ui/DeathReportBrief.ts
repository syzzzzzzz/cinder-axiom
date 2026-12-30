// Collapse repetitions for presentation only; keep the physics incident journal and its order intact.
export function deathCause(events: readonly string[] | undefined, cause: string, en = false) {
  const prior = events?.at(-1);
  const chain = !events?.length ? [cause] : !cause || prior?.startsWith(cause) ? events : [...events, cause];
  const groups: { label: string; count: number }[] = [];
  for (const label of chain) {
    const prior = groups.at(-1);
    if (label === prior?.label) prior.count++; else groups.push({ label, count: 1 });
  }
  return (en ? 'Last 2s: ' : '最后 2 秒：') +
    groups.map(g => g.label + (g.count > 1 ? ' ×' + g.count : '')).join(' → ');
}
