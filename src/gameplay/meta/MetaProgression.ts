import { legendary } from './AbyssParts';
import { START_KNOWN, readPartsArchive } from '../PartsCodex';
import { isPart } from '../PartsInventory';
import type { PartId } from '../ModularWeapons';
import { readRunRecords } from '../RunRecords';
import { type Milestones, type Skin, SKINS, rewards } from './MetaMilestones';
import { natural, readRecord, writeRecord } from './LocalRecords';

export const META_KEY = 'cinder.meta.v1';
export type MetaProfile = Milestones & { collected: PartId[]; skin: Skin; wins: number };
export const corePart = (id: unknown): id is PartId => isPart(id) && !legendary(id);

// Legacy stores remain intact (including recipes above the new slot cap). Union on every read
// so a newer codex entry from another tab or an interrupted migration cannot disappear.
export function readMeta(): MetaProfile {
  const old = readRunRecords(), archive = readPartsArchive(), r = readRecord(META_KEY);
  const collected = [...new Set([...START_KNOWN, ...archive.known,
    ...Array.isArray(r.collected) ? r.collected : []].filter(corePart))];
  const depth = Math.max(1, natural(r.depth, 10000), natural(old.bestAbyssDepth, 10000),
    old.cleanWins ? 4 : 1);
  const wins = Math.max(old.cleanWins, natural(r.wins));
  const profile: MetaProfile = {
    count: collected.length, collected, depth, wins,
    faraday: r.faraday === true || wins > 0, won: r.won === true || wins > 0, skin: 'default',
  };
  const candidate = SKINS.find(id => id === r.skin);
  if (candidate && rewards(profile).skins.includes(candidate)) profile.skin = candidate;
  return profile;
}

export function advanceMeta(event: { depth?: number; faraday?: boolean; won?: boolean; skin?: Skin } = {}) {
  const m = readMeta();
  m.depth = Math.max(m.depth, natural(event.depth, 10000));
  m.faraday ||= !!event.faraday;
  m.won ||= !!event.won;
  if (event.skin && rewards(m).skins.includes(event.skin)) m.skin = event.skin;
  writeRecord(META_KEY, m);
  return m;
}

export const metaBonuses = (unlocked = false) => rewards(readMeta(), unlocked);
export function standardPool(daily = false) {
  if (daily) return ['brine', 'iron', 'pulse', 'coolant', 'electrode', 'flux', 'galvanic', 'twin', 'vent'] as PartId[];
  const meta = readMeta(), { extra } = rewards(meta);
  return [...new Set([...meta.collected.filter(id => !['flux','galvanic','twin','vent'].includes(id)),
    ...extra.filter(isPart)])];
}
