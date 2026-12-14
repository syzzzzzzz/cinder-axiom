import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';

const biomes = new Set('MINES FLOODED CORROSIVE FOUNDRY FROZEN_VAULT CRYSTAL_HALL'.split(' '));
const families = new Set('nvidia amd intel apple qualcomm arm software other'.split(' '));
const picks = new Set([
  'SPARK_BOLT', 'FIREBALL', 'OIL_FLASK', 'WATER_FLASK',
  'fireWard', 'insulated', 'jetTank', 'lifesteal', 'reservoir', 'quick', 'focus', 'relic',
  'OVERHEAT', 'RECOIL', 'BLOOD', 'FOCUS', 'WET_CRIT', 'ACID_FLASK', 'MINING_LASER', 'CHAIN_LIGHTNING',
]);
const base = ['v', 'type', 'sessionId', 'runId', 'at'];
const summary = ['depth', 'biome', 'activeMs', 'kills', 'environmentKills', 'breachKills', 'backdraftKills',
  'physicalChainKills'];
const fields = {
  run_start: ['depth', 'biome', 'kit', 'previousDeathRunId', 'restartedWithin30s'],
  run_end: [...summary, 'outcome'], player_death: summary, run_abandoned: summary,
  shrine_pick: ['depth', 'biome', 'pick', 'source'],
  gpu_benchmark: ['family', 'hardwareAccelerated', 'gpuTimingSupported', 'gpuTotalMs', 'cpuSubmitMs'],
};
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const uuid = v => typeof v === 'string' && uuidPattern.test(v);
const integer = (v, lo, hi) => Number.isSafeInteger(v) && v >= lo && v <= hi;
const ms = v => v === null || (Number.isFinite(v) && v >= 0 && v <= 60000);
export function validEvent(e, t) {
  if (!e || typeof e !== 'object' || typeof e.type !== 'string' ||
    !Object.hasOwn(fields, e.type) || e.v !== 1) return false;
  if (!uuid(e.sessionId) || !uuid(e.runId) || !integer(e.at, t - 7 * 86400000, t + 300000)) return false;
  if (!Object.keys(e).every(k => base.includes(k) || fields[e.type].includes(k))) return false;
  if (e.type === 'run_start') {
    if ('kit' in e && !['oil', 'storm'].includes(e.kit)) return false;
    if (!biomes.has(e.biome) || !integer(e.depth, 1, 1000000)) return false;
    return (!('previousDeathRunId' in e) && !('restartedWithin30s' in e)) ||
      (uuid(e.previousDeathRunId) && e.previousDeathRunId !== e.runId && e.restartedWithin30s === true);
  }
  if (e.type === 'gpu_benchmark') {
    return families.has(e.family) && [true, false, null].includes(e.hardwareAccelerated) &&
      typeof e.gpuTimingSupported === 'boolean' && ms(e.gpuTotalMs) && ms(e.cpuSubmitMs) &&
      (e.family !== 'software' || e.hardwareAccelerated === false) && (e.gpuTimingSupported || e.gpuTotalMs === null);
  }
  if (!biomes.has(e.biome) || !integer(e.depth, 1, 1000000)) return false;
  if (e.type === 'shrine_pick')
    return picks.has(e.pick) && (!('source' in e) || ['shrine', 'cache'].includes(e.source));
  return integer(e.activeMs, 0, 30 * 86400000) && integer(e.kills, 0, 10000000) &&
    integer(e.environmentKills, 0, e.kills) && integer(e.breachKills, 0, e.environmentKills) &&
    integer(e.backdraftKills, 0, e.environmentKills) &&
    (!('physicalChainKills' in e) || integer(e.physicalChainKills, 0, e.environmentKills)) &&
    e.breachKills + e.backdraftKills + (e.physicalChainKills ?? 0) <= e.environmentKills &&
    (e.type !== 'run_end' || ['death', 'victory'].includes(e.outcome));
}
const median = values => {
  if (!values.length) return null;
  const s = [...values].sort((a,b) => a-b), mid = Math.floor(s.length / 2);
  return (s[mid] + s[Math.floor((s.length - 1) / 2)]) / 2;
};
const ratio = (a, b) => b ? a / b : null;
const inc = (o, k) => o[k] = (o[k] || 0) + 1;
export async function aggregateFile(file, now = Date.now()) {
  const runs = new Map(), picks = {}, gpu = {}, startingKits = {}, picksBySource = {shrine: {}, cache: {}};
  try {
    const stream = createReadStream(file, { encoding: 'utf8' });
    for await (const line of createInterface({ input: stream, crlfDelay: Infinity })) {
      let e;
      try { e = JSON.parse(line); } catch { continue; }
      if (!validEvent(e, e?.at)) continue;
      if (e.type === 'gpu_benchmark') {
        const kind = e.hardwareAccelerated === true ? 'hardware'
          : e.hardwareAccelerated === false ? 'software' : 'unknown';
        const g = gpu[kind + ':' + e.family] ??= { count: 0, gpu: [], cpu: [] };
        g.count++;
        if (e.gpuTimingSupported && e.gpuTotalMs !== null) g.gpu.push(e.gpuTotalMs);
        if (e.cpuSubmitMs !== null) g.cpu.push(e.cpuSubmitMs);
        continue;
      }
      if (e.type === 'shrine_pick') {
        inc(picks, e.pick);
        inc(picksBySource[e.source || 'shrine'], e.pick);
        continue;
      }
      const key = e.sessionId + ':' + e.runId;
      if (!runs.has(key)) runs.set(key, {});
      const run = runs.get(key);
      // Prefer the earliest copy, independent of HTTP arrival order.
      if (!run[e.type] || run[e.type].at > e.at) run[e.type] = e;
    }
  } catch (err) { if (err.code !== 'ENOENT') throw err; }
  const deaths = {}, durations = [], bins = { under10m: 0, from10to20m: 0, from20to30m: 0, overOrEqual30m: 0 };
  const restarts = new Set();
  for (const {run_start: s} of runs.values()) {
    if (s?.kit) inc(startingKits, s.kit);
    if (!s?.previousDeathRunId) continue;
    const key = s.sessionId + ':' + s.previousDeathRunId;
    const death = runs.get(key)?.player_death;
    if (death && s.at >= death.at && s.at - death.at <= 30000) restarts.add(key);
  }
  let eligible = 0, pending = 0, kills = 0, environment = 0, breach = 0, backdraft = 0, physicalChain = 0;
  for (const [key, run] of runs) {
    if (run.player_death) {
      const d = run.player_death;
      inc(deaths, d.biome + ':' + d.depth);
      if (restarts.has(key) || now - d.at >= 30000) eligible++;
      else pending++;
    }
    const r = run.run_end || run.player_death || run.run_abandoned;
    if (!r) continue;
    durations.push(r.activeMs);
    const m = r.activeMs / 60000;
    inc(bins, m < 10 ? 'under10m' : m < 20 ? 'from10to20m' : m < 30 ? 'from20to30m' : 'overOrEqual30m');
    kills += r.kills; environment += r.environmentKills; breach += r.breachKills; backdraft += r.backdraftKills;
    physicalChain += r.physicalChainKills ?? 0;
  }
  const choices = Object.entries(picks).sort((a,b) => b[1] - a[1]), count = choices.reduce((s, v) => s + v[1], 0);
  return {
    sessionsWithRunEvents: new Set([...runs.keys()].map(k => k.split(':')[0])).size,
    observedRuns: durations.length, medianActiveMs: median(durations), activeDurationBins: bins,
    restartedWithin30s: { matched: restarts.size, eligible, pending, rate: ratio(restarts.size, eligible) },
    startingKits, picksBySource,
    shrinePicks: { choices, entropyBits: choices.reduce((h,[,n]) => h - n/count * Math.log2(n/count), 0) },
    deathsByBiomeAndDepth: deaths, kills: { total: kills, environment, breach, backdraft, physicalChain,
      environmentRate: ratio(environment, kills), breachRate: ratio(breach, kills),
      backdraftRate: ratio(backdraft, kills), physicalChainRate: ratio(physicalChain, kills) },
    clientReportedGpu: Object.fromEntries(Object.entries(gpu).map(([k,g]) => [k, {
      reports: g.count, validGpuSamples: g.gpu.length, medianGpuMs: median(g.gpu), medianCpuSubmitMs: median(g.cpu),
    }])),
  };
}
