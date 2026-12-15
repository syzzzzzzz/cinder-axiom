import type { AchievementId } from './AchievementCatalog';
import { isBadge } from './AchievementCatalog';
import { readRecord, writeRecord } from '../meta/LocalRecords';

export interface IAchievementTransport { unlock(id: AchievementId): void }
export class SteamAchievementBridge implements IAchievementTransport {
  constructor(private readonly send: (id: AchievementId) => void) {}
  unlock(id: AchievementId) {
    if (isBadge(id)) this.send(id);
  }
}

export const BADGE_KEY = 'cinder.badges.v1';
export function readBadges() {
  const list = readRecord(BADGE_KEY).ids;
  return new Set(Array.isArray(list) ? list.filter(isBadge) : []);
}
export class LocalAchievements implements IAchievementTransport {
  unlock(id: AchievementId) {
    const ids = readBadges();
    ids.add(id);
    writeRecord(BADGE_KEY, { ids: [...ids] });
  }
}
