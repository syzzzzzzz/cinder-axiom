// Cumulative, deliberately scoped: new shot records, pierced sets, per-volley hit sets.
// Excludes array engine backing stores, GC time, and unrelated allocations.
export let hotPathAllocations = 0;
export function noteProjectileAllocations(count: number) { hotPathAllocations += count; }
