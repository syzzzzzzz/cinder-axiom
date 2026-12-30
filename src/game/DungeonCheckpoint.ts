import { checkpointableRun } from '../gameplay/Ascension';
import { validStories } from '../gameplay/events/MultiActChains';
import { PascalHydroTitan } from '../gameplay/bosses/PascalHydroTitan';
import { abyssBossAt } from '../gameplay/bosses/AbyssBossVariants';
import { activeMarket } from '../gameplay/HolyMarket';
import { expeditionState } from '../gameplay/Expedition';
import { hallEffects } from '../gameplay/PactProgression';
import { livingResources, validLivingResources } from '../gameplay/LivingResources';
import { isModular, toolbox } from '../gameplay/DungeonRigging';
import { mayAssemble, validateToolbox } from '../gameplay/PartsInventory';
import { decodeKernelLane } from './DungeonKernelCompression';
import { deathJournal } from '../gameplay/EnemyDeaths';
import { reinforceDungeon } from '../gameplay/DungeonFoundations';
import { reinforceVaultFrame } from '../gameplay/PhysicalVaultFixtures';
import { DungeonLab } from '../gameplay/DungeonLab';
import { DungeonCombat } from '../gameplay/DungeonCombat';
import { EnvironmentalSupplies } from '../gameplay/EnvironmentalSupplies';
import { validCampaign } from '../gameplay/meta/Campaign';
import { lessonFor, restoreLesson, type Lesson } from '../gameplay/DungeonLesson';
import { pocketBottleState } from '../gameplay/PocketBottle';
import { applyMutators, type MutatorState } from '../gameplay/Mutators';
import { generateMacroTower } from '../gameplay/MacroTower';
import { generateBossCathedral } from '../gameplay/BossCathedral';
import { registerOneWayPlatforms } from '../gameplay/Player';
import { BossCrucible } from '../gameplay/BossCrucible';
import { bindDungeonBoss, isPhysicalBossHall } from '../gameplay/DungeonBossHost';
import { bindCritical } from '../gameplay/EnemyPhysicalContact';
import type { LoreCheckpoint } from '../lore/LoreDirector';
import { LoreDirector } from '../lore/LoreDirector';
import { Wands, type SpellTarget } from '../gameplay/Wands';
import { decodeSnapshot } from '../sim-core/SnapshotCodec';
import { loadCheckpoint, captureCheckpoint } from './SimulationCheckpoint';
import { packDungeonGraph, unpackDungeonGraph } from './DungeonStateGraph';
import { dungeonSaveTypes } from './DungeonSaveTypes';
import { DungeonActorWake } from './DungeonActorWake';
import type { GameStructures } from './GameStructures';
import type { StartRunOptions } from './GameTypes';

import { encodeDungeonFrame, sections, VERSION } from './DungeonFrameEncoding';
type WandsState = ReturnType<Wands['exportRuntime']>;
type Pocket = ReturnType<typeof pocketBottleState>;
type DiscoveryIds = import('../progression/DiscoverySignals').DiscoveryId[];
type FullHost = {
  terrainVersion?: 1;
  pactVersion?: 1;
  dungeon: DungeonLab;
  actorCells: DungeonActorWake['positions'];
  mutators?: MutatorState;
  loot?: EnvironmentalSupplies;
  lesson?: Lesson;
  pocket: Pocket;
  wand: WandsState;
  lore: LoreCheckpoint;
  options: StartRunOptions;
  discoveries: DiscoveryIds;
  paused: boolean;
  requestedIgnition: boolean;
};
function insist(v: unknown, reason: string): asserts v {
  if (!v) throw new RangeError('Dungeon save: ' + reason);
}
function targets(d: DungeonLab): readonly SpellTarget[] {
  const guard = activeMarket(d)?.guardian;
  return [...d.enemies.audioTargets, ...d.contraptions?.targets ?? [], ...d.boss?.targets ?? [],
    ...(guard ? [guard] : [])];
}
const position = (n: number) => Number.isFinite(n);

export interface DungeonSaveInput {
  dungeon: DungeonLab;
  structures: GameStructures;
  actorWake: DungeonActorWake;
  lore: LoreCheckpoint;
  options: StartRunOptions;
  discoveries: DiscoveryIds;
  paused: boolean;
  requestedIgnition: boolean;
}

export function captureDungeonFrame(input: DungeonSaveInput, quiescentWorker = false) {
  const d = input.dungeon, sim = d.sim, w = sim.world, tick = sim.ticks;
  insist(d.layout && checkpointableRun(d.run) && !d.wizard.player.dead, 'live dungeon required');
  const host: FullHost = {
    terrainVersion: 1, pactVersion: 1,
    dungeon: d, actorCells: input.actorWake.positions, mutators: d.effects?.checkpoint(),
    loot: DungeonCombat.loot(d), lesson: lessonFor(d), pocket: pocketBottleState(d),
    wand: d.wizard.wands.exportRuntime(targets(d)), lore: input.lore, options: input.options,
    discoveries: input.discoveries, paused: input.paused, requestedIgnition: input.requestedIgnition,
  };
  const graph = packDungeonGraph(host, dungeonSaveTypes, { sim, w });
  const kernel = captureCheckpoint(sim, input.structures, {}, true, quiescentWorker);
  return { kernel, graph, width: w.width, height: w.height, tick };
}

export async function storeDungeonFrame(input: DungeonSaveInput, quiescentWorker = false) {
  return encodeDungeonFrame(captureDungeonFrame(input, quiescentWorker));
}

export async function restoreDungeonFrame(bytes: Uint8Array) {
  const frame = await decodeSnapshot(bytes, { materialVersion: VERSION, requiredIds: sections });
  insist(frame.sections.length === sections.length, 'unexpected sections');
  const [kernel, graph, lanes] = frame.sections;
  const { sim, structures } = await loadCheckpoint(await decodeKernelLane(kernel.bytes)), w = sim.world;
  insist(frame.tick === sim.ticks && frame.width === w.width && frame.height === w.height, 'header mismatch');
  const host = unpackDungeonGraph(graph.bytes, lanes.bytes, dungeonSaveTypes, { sim, w }) as FullHost;
  const d = host?.dungeon;
  insist(d instanceof DungeonLab && d.sim === sim && typeof d.run.seed === 'string' &&
    d.run.seed.length <= 48 && checkpointableRun(d.run) && Number.isSafeInteger(d.run.floor) &&
    d.run.floor > 0 && d.run.floor <= 10000 && d.layout, 'invalid live run');
  insist(d.run.campaign===undefined || validCampaign(d.run.campaign,d.run.seed),'invalid campaign');
  d.enemies.deaths ??= deathJournal();
  const p = d.wizard.player;
  if (p.resources === undefined) p.resources = livingResources();
  d.run.savedMiners ??= [];
  const legacy = !d.run.expedition;
  d.run.expedition ??= expeditionState();
  const journey=d.run.expedition;
  journey.chains??=[];journey.storySites??=[];journey.seen??=[];
  journey.chassis??={};journey.cores??=0;journey.overclock??=-1;journey.halfPrice??=-1;
  insist(validStories(journey.chains,journey.storySites,w.width,w.height),'invalid stories');
  insist(p.resources && validLivingResources(p.resources, d.run.expedition.glass), 'invalid living resources');
  insist(!p.dead && [p.x, p.y, p.hp, p.vx, p.vy].every(position) && p.x >= 0 && p.y >= 0 &&
    p.x + p.width <= w.width && p.y + p.height <= w.height && p.hp <= p.maxHp &&
    p.hp + p.resources.wound <= p.maxHp + 1e-9, 'invalid player');
  insist(host.actorCells instanceof Map && host.actorCells.size <= 256 && host.pocket &&
    Array.isArray(host.pocket.held) && host.pocket.held.length <= 24 &&
    typeof host.requestedIgnition === 'boolean' && typeof host.paused === 'boolean' &&
    Array.isArray(host.discoveries), 'invalid host state');
  insist(host.terrainVersion === 1 || host.terrainVersion === undefined, 'unknown terrain version');
  if (host.terrainVersion === undefined) {
    reinforceDungeon(w, d.tower ?? d.layout, true);
    const v = d.tower?.vault;
    if (v) reinforceVaultFrame(w, v.x, v.y);
  }
  const lore = new LoreDirector();
  lore.restore(host.lore);
  const wands = new Wands();
  Object.assign(d.wizard, { wands });
  // Older host graphs stored a data property that would shadow the new held-cast accessor.
  Reflect.deleteProperty(d.wizard, 'casting');
  d.wizard.resetCast();
  d.towerFactory = generateMacroTower;
  d.cathedralFactory = generateBossCathedral;
  d.contraptions?.bindTargets();
  d.biomeContraptions?.bindOptics();
  if (d.boss?.variantId) {
    const expected = d.tower?.arena ? abyssBossAt(d.run.floor,d.run.seed) :
      d.run.floor%4===3 ? 'faraday_superconducting' : 'crucible_fission_corona';
    insist(d.run.floor >= 7 && d.boss.variantId === expected, 'invalid boss depth');
  }
  if (d.boss instanceof PascalHydroTitan) d.boss.bindTargets();
  if (d.boss instanceof BossCrucible) d.boss.bindTargets();
  bindDungeonBoss(d);
  wands.owner = p; wands.importRuntime(host.wand, targets(d), sim);
  if (isModular(d)) {
    const box = toolbox(d), rigSlots = wands.slots.slice(0, 2);
    const rigs = rigSlots.flatMap(q => q.rig ? [q.rig] : []);
    insist(rigs.length === 2 && wands.slots.slice(2).every(q => !q.rig) && validateToolbox(box) &&
      mayAssemble(box, rigs, 0, rigs[0]), 'invalid hardware inventory');
  }
  const annex = isPhysicalBossHall(d.tower?.title);
  insist(host.pactVersion === undefined || host.pactVersion === 1, 'unknown pact version');
  if (host.pactVersion === undefined) d.run.restoreLegacyPacts(annex);
  else if (legacy) d.run.freezeLegacyFloor();
  const mutators = activeMarket(d) ? [] : d.tower?.cathedral ? hallEffects(d.run.mutatorIds) : d.run.mutatorIds;
  d.effects = d.tower && host.mutators ?
    applyMutators(sim, d.tower, mutators,
      d.run.seed + ':' + d.run.floor, host.mutators) : null;
  if (d.tower?.oneWayPlatforms) registerOneWayPlatforms(w, d.tower.oneWayPlatforms);
  Object.assign(pocketBottleState(d), host.pocket);
  restoreLesson(d, host.lesson);
  DungeonCombat.bind(d, host.loot ?? new EnvironmentalSupplies());
  d.bindCombatNotifications();
  for (const e of d.enemies.audioTargets) bindCritical(sim, e, d.enemies.onNotice);
  if (d.biomeContraptions) d.biomeContraptions.onWarn = () => p.onDangerCue?.('attack');
  structures.bindContactPlayer(p);
  const actorWake = new DungeonActorWake();
  actorWake.restore(w, host.actorCells);
  return { sim, structures, d, actorWake, lore: host.lore, options: host.options, paused: host.paused,
    discoveries: host.discoveries, requestedIgnition: host.requestedIgnition };
}
