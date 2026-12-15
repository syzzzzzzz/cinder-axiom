import type { AchievementId } from './AchievementCatalog';
import { LocalAchievements, readBadges, type IAchievementTransport } from './SteamAchievementBridge';
import { readRecord, writeRecord, natural } from '../meta/LocalRecords';
import { CHASSIS, type Ending } from '../meta/CareerStatsStore';

type Count = 'quench' | 'slide' | 'slam' | 'program' | 'siphon' | 'pact';
export type BadgeEvent =
  | { kind: Count | 'crush' | 'hydrogen' | 'guardian' | 'elite' | 'recipe' | 'smelt' | 'legendary' }
  | { kind: 'victim'; enemy: string; cause: string }
  | { kind: 'rescue' | 'codex' | 'clues' | 'chain' | 'slot'; value: number }
  | { kind: 'depth'; depth: number; starter: string }
  | { kind: 'boss'; depth: number; variant?: string; untouched: boolean }
  | { kind: 'clear'; ticks: number; glass: boolean; official: boolean }
  | { kind: 'ending'; ending: Exclude<Ending,'death'> };

const KEY = 'cinder.counters.v1';
export const badgeProgress = () => ({ crush:0, swaps:0 });
const limits: Record<Count, [number, AchievementId]> = {
  quench:[10,'ACH_PHYS_QUENCH_10'], slide:[20,'ACH_COMB_SLIDE_KICK_20'], slam:[15,'ACH_COMB_AIR_SLAM_15'],
  program:[10,'ACH_ART_PROGRAM_KILL'], siphon:[50,'ACH_ART_SIPHON_50'], pact:[5,'ACH_WALK_CONTRACT_5'],
};
const oneShot = {
  hydrogen:'ACH_PHYS_HYDROGEN_BLAST', guardian:'ACH_COMB_GUARDIAN_SLAYER', elite:'ACH_COMB_ELITE_DUAL',
  recipe:'ACH_ART_FIRST_RECIPE', smelt:'ACH_ART_SMELTER', legendary:'ACH_ART_LEGENDARY_EQUIP',
} as const;

const deaths = new Map<string, AchievementId>([
  ['mag_lev_hammerguard:环境涡流坠毁', 'ACH_PHYS_EDDY_HAMMER'],
  ['crucible_solderer:环境急冷', 'ACH_PHYS_THERMAL_SHOCK'],
  ['supercooled_brittle_spider:环境热冲击', 'ACH_PHYS_THERMAL_SHOCK'],
  ['arcing_hydra:环境盐水短路', 'ACH_PHYS_SHORT_CIRCUIT'],
  ['cryo_oil_leech:环境冻油燃烧', 'ACH_PHYS_OIL_TORCH'],
  ['refracting_prism_wraith:环境破镜', 'ACH_PHYS_PRISM_SHATTER'],
]);

// Only transition callbacks call record(). Run counters travel with the host graph, lifetime totals stay local.
export class AchievementTracker {
  private readonly earned = readBadges();
  private readonly local = new LocalAchievements();
  constructor(private readonly run = badgeProgress(), private readonly transport?: IAchievementTransport,
    private readonly notify?: (id: AchievementId) => void) {}

  private award(id?: AchievementId) {
    if (!id || this.earned.has(id)) return;
    this.earned.add(id);
    this.local.unlock(id);
    try { this.transport?.unlock(id); } catch { /* Optional desktop bridge must never abort a run. */ }
    this.notify?.(id);
  }

  record(e: BadgeEvent) {
    if (Object.hasOwn(oneShot, e.kind)) return this.award(oneShot[e.kind as keyof typeof oneShot]);
    if (Object.hasOwn(limits, e.kind)) {
      const [limit,id] = limits[e.kind as Count];
      if (this.earned.has(id)) return;
      const values = readRecord(KEY);
      values[e.kind] = natural(values[e.kind]) + 1;
      writeRecord(KEY, values);
      if (values[e.kind] === limit) this.award(id);
      return;
    }
    switch (e.kind) {
      case 'victim': return this.award(deaths.get(e.enemy + ':' + e.cause));
      case 'crush': if (++this.run.crush >= 15) this.award('ACH_PHYS_CRUSH_15'); break;
      case 'slot': this.run.swaps |= e.value & 15; break;
      case 'chain': if (e.value >= 4) this.award('ACH_PHYS_CHAIN_4'); break;
      case 'codex':
        if (e.value >= 12) this.award('ACH_ART_CODEX_12');
        if (e.value >= 23) this.award('ACH_ART_CODEX_ALL');
        break;
      case 'clues': if (e.value >= 24) this.award('ACH_WALK_ALL_CLUES'); break;
      case 'depth': {
        if (e.depth >= 7) this.award('ACH_WALK_ABYSS_7');
        if (e.depth >= 12) this.award('ACH_WALK_ABYSS_12');
        const index = CHASSIS.findIndex(id => e.starter === id);
        if (e.depth !== 2 || index < 0) break;
        const r = readRecord(KEY), mask = natural(r.chassis, 63) | 1 << index;
        writeRecord(KEY, { ...r, chassis:mask });
        if (mask === 63) this.award('ACH_ART_ALL_CHASSIS');
        break;
      }
      case 'rescue': {
        const r = readRecord(KEY), mask = natural(r.rescue,7) | (e.value & 7);
        writeRecord(KEY, { ...r, rescue:mask });
        if (mask === 7) this.award('ACH_WALK_RESCUE_ALL');
        break;
      }
      case 'boss':
        if (e.depth === 3 && e.untouched) this.award('ACH_COMB_FARADAY_NOHIT');
        if (e.depth >= 8 && e.variant === 'crucible_fission_corona') this.award('ACH_COMB_CORONA_SLAYER');
        if (e.depth >= 7 && e.variant === 'faraday_superconducting') this.award('ACH_COMB_SUPERCONDUCT_SLAYER');
        break;
      case 'clear':
        if (e.ticks > 0 && e.ticks <= 72000) this.award('ACH_COMB_SPEEDRUN_20');
        if (e.glass) this.award('ACH_COMB_GLASS_CLEAR');
        if (e.official) this.award('ACH_WALK_DAILY_CLEAR');
        if (this.run.swaps === 15) this.award('ACH_ART_FULL_SWAP_CLEAR');
        break;
      case 'ending': this.award(('ACH_WALK_ENDING_' + e.ending) as AchievementId); break;
    }
  }
}
