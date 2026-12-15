import { readRecord, writeRecord, natural } from './LocalRecords';
import type { Rig } from '../ModularWeapons';

export const CAREER_KEY = 'cinder.career.v1';
export const CAUSES = ['crush', 'arc', 'blast', 'acid', 'cold', 'direct'] as const;
export const CHASSIS = ['jet', 'rail', 'prism', 'mortar', 'pulse', 'drill'] as const;
export const LOADS = ['empty', 'iron', 'oil', 'brine', 'mercury', 'acid'] as const;
export type Ending = 'A' | 'B' | 'C' | 'death';
export const emptyKills = () => ({ crush:0, arc:0, blast:0, acid:0, cold:0, direct:0 });
export type Kills = ReturnType<typeof emptyKills>;
function object(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' ? v as Record<string, unknown> : {};
}
function slots(ids: readonly string[], raw: unknown) {
  return ids.map(id => {
    const r = object(object(raw)[id]), used = natural(r.used);
    return { id, used, wins: Math.min(used, natural(r.wins)) };
  });
}
export function readCareer() {
  const s = readRecord(CAREER_KEY), kills = emptyKills();
  for (const key of CAUSES) kills[key] = natural(object(s.kills)[key]);
  return { runs:natural(s.runs), deepest:natural(s.deepest), best:natural(s.best), total:natural(s.total),
    A:natural(s.A), B:natural(s.B), C:natural(s.C), physical:natural(s.physical), kills,
    chassis:slots(CHASSIS,s.chassis), loads:slots(LOADS,s.loads),
    finished:Array.isArray(s.finished) ? s.finished.filter(i => typeof i === 'string') as string[] : [] };
}

export function settleCareer(id: string, depth: number, ticks: number, ending: Ending, rig: Rig,
  kills: Kills, physical: number, total: number) {
  const s = readCareer();
  if (!id || s.finished.includes(id)) return false;
  s.finished.push(id);
  s.runs++;
  s.deepest = Math.max(s.deepest, depth);
  if (ending !== 'death') {
    s[ending]++;
    if ((ending === 'A' || ending === 'C') && ticks && (!s.best || ticks < s.best)) s.best = ticks;
  }
  for (const key of CAUSES) s.kills[key] += natural(kills[key]);
  s.total += natural(total);
  s.physical += natural(physical);
  function record(pool: typeof s.chassis, part?: string) {
    const row = pool.find(q => q.id === part);
    if (row) { row.used++; if (ending !== 'death') row.wins++; }
    return Object.fromEntries(pool.map(q => [q.id,q]));
  }
  const chassis = rig.CHASSIS === 'superrail' ? 'rail' : rig.CHASSIS;
  return writeRecord(CAREER_KEY, { ...s, chassis: record(s.chassis,chassis),
    loads: record(s.loads, rig.PAYLOAD) });
}

export function rankings(rows: ReturnType<typeof readCareer>['chassis']) {
  const played = rows.filter(r => r.used > 0);
  return { favorite: [...played].sort((x,y) => y.used-x.used)[0],
    best: played.sort((x,y) => y.wins/y.used-x.wins/x.used || y.used-x.used)[0] };
}
