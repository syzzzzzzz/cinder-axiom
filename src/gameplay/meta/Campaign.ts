import type { DungeonLab } from '../DungeonLab';
import type { RoguelikeRun } from '../RoguelikeRun';
import { dailyPlan, type Daily } from '../DailyRun';
import type { AchievementId } from '../achievements/AchievementCatalog';
import type { IAchievementTransport } from '../achievements/SteamAchievementBridge';
import type { Rig } from '../ModularWeapons';
import { AchievementTracker, badgeProgress, type BadgeEvent } from '../achievements/AchievementTracker';
import { enterDaily, postDaily } from '../DailyBoardStorage';
import { CAUSES, emptyKills, settleCareer, type Ending } from './CareerStatsStore';
import { advanceMeta, readMeta } from './MetaProgression';
import { natural } from './LocalRecords';
import { flags, rewards } from './MetaMilestones';
import { setFinish } from './WeaponCosmetics';

// Plain data, deliberately included in the PHS3 host graph. External listeners are never serialized.
export function newCampaign(id: string, daily?: Daily) {
  const m = readMeta();
  return { id, daily, startCount:m.count, startFlags:flags(m), starter:'', depth:0, encountered:0, hit:false,
    badges:badgeProgress(), kills:emptyKills(), physical:0, rescued:0, smelts:0, guardians:0, pactFloor:0,
    settled:false, cleared:false };
}
type Campaign = ReturnType<typeof newCampaign>;
export function validCampaign(c:Campaign, seed:string) {
  if (!c || typeof c.id!=='string' || !c.id || c.id.length>64 || !Array.isArray(c.startFlags) ||
      c.startFlags.length!==9 || !c.startFlags.every(x=>typeof x==='boolean') ||
      typeof c.starter!=='string' || c.starter.length>16 ||
      !c.kills || !c.badges || !CAUSES.every(k=>c.kills[k]===natural(c.kills[k])) ||
      ![c.hit,c.settled,c.cleared].every(v=>typeof v==='boolean')) return false;
  const nums=[c.startCount,c.depth,c.encountered,c.physical,c.rescued,c.smelts,c.guardians,c.pactFloor,
    c.badges.crush,c.badges.swaps];
  if (!nums.every(v=>v===natural(v)) || c.startCount>23 || c.rescued>7 || c.badges.swaps>15) return false;
  if (!c.daily) return c.daily===undefined;
  try {
    const p=dailyPlan(c.daily.date);
    return c.id===c.daily.id && seed===p.seed && seed===c.daily.seed && p.starterKit===c.daily.starterKit &&
      p.mutation===c.daily.mutation && typeof c.daily.official==='boolean';
  } catch { return false; }
}
type Expedition = {
  rescues:number; smelts:number; guardians:number; glass:boolean; discount:boolean; freeRefresh:boolean;
};
declare module '../RoguelikeRun' {
  interface RoguelikeRun { campaign?: Campaign }
}
type Session = { run:RoguelikeRun; state:Campaign; tracker:AchievementTracker };
const users = new WeakMap<object,Session>();
function eligible(r:RoguelikeRun) { return !r.isSandboxed && !r.debugAssisted; }
export function diary(owner:object) {
  const entry = users.get(owner);
  if (entry && entry.run.campaign === entry.state && eligible(entry.run)) return entry;
}
export function signal(owner:object, e:BadgeEvent) { diary(owner)?.tracker.record(e); }
function contract(r:RoguelikeRun) {
  return (r as RoguelikeRun & { expedition?:Expedition }).expedition;
}
export function isDaily(run:RoguelikeRun) { return !!run.campaign?.daily; }
export function beginCampaign(d:DungeonLab, id:string, date?:string) {
  const daily = date ? enterDaily(id,date) : undefined;
  const r = d.run, e = contract(r), bonuses = rewards(readMeta());
  r.campaign = newCampaign(id,daily);
  if (e) {
    e.discount = !daily && bonuses.discount;
    e.freeRefresh = !daily && bonuses.freeRefresh;
  }
}
export function bindCampaign(d:DungeonLab, notify?:(id:AchievementId)=>void, bridge?:IAchievementTransport) {
  const r=d.run, state=r.campaign;
  if (!state || !eligible(r)) return;
  const tracker = new AchievementTracker(state.badges, bridge, notify);
  const info = { run:r, state, tracker };
  for (const owner of [d,r,d.wizard.wands,d.wizard.player,d.sim,d.enemies,d.wizard.wands.programs])
    users.set(owner,info);
  setFinish(d, readMeta().skin);
  if (state.depth !== r.floor) {
    state.depth = r.floor;
    const m=advanceMeta({ depth:r.floor });
    tracker.record({ kind:'depth', depth:r.floor, starter:state.starter });
    tracker.record({ kind:'codex', value:m.count });
    if (r.floor > 1 && r.mutatorIds.length && state.pactFloor === r.floor) {
      tracker.record({ kind:'pact' });
      state.pactFloor=0;
    }
    if (state.daily) postDaily(state.daily,r.floor,r.activeTicks,r.kills,'playing',currentRig(d));
  }
}
export function currentRig(d:DungeonLab):Rig {
  const w=d.wizard.wands;
  return w.slots[w.selected]?.rig ?? w.slots.find(slot => slot.rig?.CHASSIS)?.rig ?? {};
}
export function readyStarter(d:DungeonLab) {
  if (d.run.floor === 1 && d.run.campaign) d.run.campaign.starter=currentRig(d).CHASSIS ?? '';
}

export function onExpedition(d:DungeonLab) {
  const data=diary(d), e=contract(d.run);
  if (!data || !e) return;
  const {state:s,tracker:t}=data;
  if (e.rescues !== s.rescued) t.record({kind:'rescue',value:s.rescued=e.rescues});
  if (e.smelts > s.smelts) { s.smelts=e.smelts; t.record({kind:'smelt'}); }
  if (e.guardians > s.guardians) { s.guardians=e.guardians; t.record({kind:'guardian'}); }
}
export function chamberEntered(d:DungeonLab) {
  const state=d.run.campaign;
  if (state && state.encountered !== d.run.floor) {
    state.encountered=d.run.floor; state.hit=false;
  }
}
export function noteWound(player:object) {
  const q=diary(player);
  if (q && q.state.encountered === q.run.floor) q.state.hit=true;
}
export function onBossDeath(d:DungeonLab) {
  const data=diary(d), b=d.boss, r=d.run;
  if (!data || !b || !b.dead) return;
  const variant = 'variantId' in b && typeof b.variantId === 'string' ? b.variantId : undefined;
  data.tracker.record({kind:'boss',depth:r.floor,variant,
    untouched:data.state.encountered===r.floor && !data.state.hit});
  if (r.floor === 3) advanceMeta({faraday:true});
  if (r.floor === 4 && !data.state.cleared) {
    data.state.cleared=true;
    data.tracker.record({ kind:'clear', ticks:r.activeTicks, glass:contract(r)?.glass ?? false,
      official:!!data.state.daily?.official });
    advanceMeta({won:true});
  }
}
export function onBank(d:DungeonLab) {
  if (diary(d)) signal(d,{kind:'codex',value:advanceMeta().count});
}
export function abandon(d:DungeonLab) {
  const {run:r}=d, state=r.campaign;
  if (state?.daily && !state.settled) postDaily(state.daily,r.floor,r.activeTicks,r.kills,'abandoned',currentRig(d));
}
export function conclude(d:DungeonLab, ending:Ending) {
  const track=diary(d), r=d.run;
  if (!track) return false;
  const {state:s,tracker}=track, rig=currentRig(d);
  onExpedition(d); onBank(d);
  if (ending !== 'death') tracker.record({kind:'ending',ending});
  if (s.settled) return false;
  s.settled=true;
  if (s.daily) postDaily(s.daily,r.floor,r.activeTicks,r.kills,ending,rig);
  return settleCareer(s.id,r.floor,r.activeTicks,ending,rig,s.kills,s.physical,r.kills);
}
