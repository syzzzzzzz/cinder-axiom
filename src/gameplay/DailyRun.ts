import { KIT_IDS } from './meta/MetaMilestones';
import { type MutatorId } from './Mutators';

// Fixed ordered protocol, independent of locale, installed unlocks and future reward-table ordering.
export const DAILY_RULES: readonly MutatorId[] = ['PERPETUAL_DARKNESS', 'ACID_DRIP', 'CRUDE_SURGE',
  'VOLATILE_PRESSURE', 'OVERCHARGED_GRID', 'SUBZERO_FREEZE'];
export const utcDay = (now = new Date()) => now.toISOString().slice(0, 10);
export function dailyPlan(date = utcDay()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || utcDay(new Date(date)) !== date) throw new RangeError('UTC date');
  function hash(channel: string) {
    let h = 2166136261;
    for (const c of 'daily:v1/' + channel + '/' + date) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    return h >>> 0;
  }
  return { date, seed: 'UTC-' + date + '-' + hash('world').toString(36),
    starterKit: KIT_IDS[hash('kit') % KIT_IDS.length], mutation: DAILY_RULES[hash('weather') % DAILY_RULES.length] };
}
export type Daily = ReturnType<typeof dailyPlan> & { id: string; official: boolean };
