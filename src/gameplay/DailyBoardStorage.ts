import { dailyPlan, type Daily, utcDay } from './DailyRun';
import { isRig, type Rig } from './ModularWeapons';
import { natural, readRecord, writeRecord } from './meta/LocalRecords';

export const BOARD_KEY = 'cinder.daily.v1';
export interface Row {
  date: string; id: string; depth: number; ticks: number; score: number;
  ending: 'A' | 'B' | 'C' | 'death' | 'abandoned' | 'playing'; rig: Rig;
}
export function dailyBoard() {
  const list = readRecord(BOARD_KEY).rows;
  const out: Row[] = [], seen = new Set<string>();
  if (Array.isArray(list)) for (const row of list) {
    if (!row || typeof row.date !== 'string' || typeof row.id !== 'string' || !row.id || seen.has(row.date) ||
        !isRig(row.rig) || !natural(row.depth) || row.score !== natural(row.score) ||
        row.ticks !== natural(row.ticks) ||
        !['A','B','C','death','abandoned','playing'].includes(row.ending)) continue;
    try { dailyPlan(row.date); } catch { continue; }
    seen.add(row.date);
    out.push(row);
  }
  return out;
}

// Reserve before entering the first floor, not on death: restarting cannot replace an official attempt.
export function enterDaily(id: string, date = utcDay()): Daily {
  const plan = dailyPlan(date), rows = dailyBoard();
  const official = !!id && !rows.some(r => r.date === date) &&
    writeRecord(BOARD_KEY, { rows: [{ id, date, depth:1, ticks:0, score:0, ending:'playing', rig:{} }, ...rows] });
  return { ...plan, id, official };
}

export function postDaily(d: Daily, depth: number, ticks: number, kills: number,
  ending: Row['ending'], rig: Rig) {
  if (!d.official || !isRig(rig) || !natural(depth) || ticks !== natural(ticks)) return false;
  const rows = dailyBoard(), row = rows.find(r => r.date === d.date);
  if (!row || row.id !== d.id || row.ending !== 'playing') return false;
  row.depth = Math.max(row.depth, depth);
  row.ticks = ticks;
  row.ending = ending;
  row.score = Math.max(0, row.depth * 1000 + natural(kills) * 25 - Math.floor(ticks / 300));
  row.rig = { ...rig };
  return writeRecord(BOARD_KEY, { rows });
}
