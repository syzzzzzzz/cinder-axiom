import { faradayTarget } from '../gameplay/DungeonBossHost';
import { showIntro,setupDialogue } from '../ui/DialogueView';
import { nearestChain } from '../gameplay/events/MultiActChainRuntime';
import { nearestEvent } from '../gameplay/events/RandomEventSolvers';
import { habitats, nativeIndex } from '../gameplay/biomes/AbyssNativeBiomes';
import { playEnding, bindAbyssShortcut } from './EndingFlow';
import { completedChains } from '../lore/ClueChainBonuses';
import { renderChains } from '../ui/CompendiumChainView';
import { mountArchive } from '../ui/CareerArchive';
import { mountAchievementToast } from '../ui/AchievementToast';
import { writeDebrief } from '../ui/MetaUnlockModal';
import { dailyPlan } from '../gameplay/DailyRun';
import { metaBonuses } from '../gameplay/meta/MetaProgression';
import { beginCampaign, bindCampaign, conclude, isDaily, readyStarter, signal } from '../gameplay/meta/Campaign';
import { t } from '../i18n/messages';
import { prepareFloor } from './PrepareFloor';
import { nearbyStation, settleParts } from '../gameplay/DungeonRigging';
import { restoreDungeonFrame } from './DungeonCheckpoint';
import type { GameSession } from './GameSession';
import type { GameHud } from './GameHud';
import type { SceneView } from './SceneView';
import type { SceneEvents } from './SceneEvents';
import type { GameAudio } from './GameAudio';
import type { RuntimeActions } from './RuntimeActions';
import type { PublicState, StarterKitId, StartRunOptions } from './GameTypes';
import * as ui from '../ui/HUD';
import { DEFAULT_DUNGEON_SEED } from '../gameplay/DungeonLab';
import { readRunRecords } from '../gameplay/RunRecords';
import { BIOME_IDS, type BiomeId } from '../gameplay/Biomes';
import { MUTATOR_IDS, type MutatorId } from '../gameplay/Mutators';
import { gameState } from './RuntimeSnapshot';
import { equipArchetype, isArchetype, isArchetypeUnlocked } from '../progression/Archetypes';
import { isStarterKit } from '../gameplay/StarterKits';
import { canReselectStarter } from '../gameplay/DungeonLesson';
import { throwPocketBottle } from '../gameplay/PocketBottle';
import { RunKitPicker } from '../ui/RunKitPicker';
import type { RunTelemetry } from './RunTelemetry';
import { ELEMENT_IDS } from '../gameplay/ElementSpells';
import type { LandmarkId } from '../gameplay/Landmarks';
const runHint = t('沿提灯向前探索；靠近可互动的物件时会显示提示。');
/** Validates run plans and owns dungeon entry, portals, ambient light and debug jumps. */
export function createRunMode(
  session: GameSession,
  hud: GameHud,
  view: SceneView,
  audio: GameAudio,
  events: SceneEvents,
  actions: Pick<RuntimeActions, 'transition' | 'toggle' | 'showWorldState' | 'enterMenu' | 'stopInput'>,
  telemetry: RunTelemetry,
) {
  setupDialogue((hz,metal)=>audio.sound.syllable(hz,metal));
  let reselect=false;
  const unlocked=()=>metaBonuses(session.runOptions.unlockAllForLab===true);
  const dailyNotice=document.createElement('strong');
  dailyNotice.id='dailyAttempt';
  dailyNotice.hidden=true;
  ui.get('hubPauseTitle').after(dailyNotice);
  const debrief=document.createElement('div');
  debrief.id='deathMeta';
  ui.get('hubDeathStats').after(debrief);
  const toast=mountAchievementToast(()=>audio.sound.discoveryPluck());
  mountArchive({ stop:actions.stopInput, clues:renderChains,
    daily:()=>{void startRoguelike('',{daily:true});},
    heat:heat=>{void startRoguelike('',{heat});},
  });
  document.addEventListener('cinder:clue', () =>
    signal(session.dungeon, { kind: 'clues', value: completedChains() }));
  document.addEventListener('cinder:ending',e=>{
    if (!(e instanceof CustomEvent)) return;
    const endings={ ending_ascend:'A',ending_abyss_conqueror:'B',ending_true_axiom:'C' } as const;
    const id=(Object.keys(endings) as (keyof typeof endings)[]).find(id=>id===e.detail);
    if (id) {
      conclude(session.dungeon,endings[id]);
      writeDebrief(session.dungeon,document.getElementById('endingRewards'));
    }
  });
  const picker = new RunKitPicker(chooseStarter,()=>{
    if (!reselect) { actions.enterMenu(); return; }
    closeStarter(); if (session.paused) actions.toggle();
  });
  const hall=document.createElement('button');
  hall.type='button'; hall.id='reselectArchetype'; hall.textContent=t('更换职业'); hall.hidden=true;
  const bottle=document.createElement('button');
  bottle.type='button'; bottle.id='throwPocketBottle'; bottle.textContent=t('投出随身瓶');
  bottle.title=t('向最近的准星方向掷出元素瓶；也可保留至圣山浸染法杖。');
  bottle.onclick=()=>{
    if (!session.isDungeon() || session.paused || session.pendingStarter) return;
    if (!throwPocketBottle(session.dungeon)) hud.hint.textContent=t('没有可投掷的元素瓶，或瓶口被地形挡住。');
  };
  ui.get('dungeonBar').append(hall,bottle);
  hall.onclick=()=>{
    if (!session.isDungeon() || session.pendingStarter || isDaily(session.dungeon.run) ||
        !canReselectStarter(session.dungeon)) return;
    if (!session.paused) actions.toggle(); reselect=true; session.pendingStarter=true;
    picker.show(session.compendium.count,session.compendium.bossDefeated,unlocked().kits);
  };
  function closeStarter() {
    picker.hide(); reselect=false;
    session.pendingStarter = false;
  }
  function applyKit(kit: StarterKitId, payload?: string) {
    const { run, wizard } = session.dungeon;
    const wands = wizard.wands;
    if (isStarterKit(kit) && !isDaily(run) && !unlocked().kits.includes(kit)) return false;
    const recipe = ELEMENT_IDS.find(id => id === payload);
    if (payload !== undefined && !recipe) return false;
    const granted = isArchetype(kit) || kit === 'RANDOM'
      ? equipArchetype(run, wands, kit, session.compendium.count, session.compendium.bossDefeated)
      : run.chooseKit(wands, kit);
    if (!granted) return false;
    if (recipe) run.learnSpell(recipe);
    readyStarter(session.dungeon);
    return true;
  }
  function protectEntry() {
    actions.stopInput();
    document.dispatchEvent(new Event('cinder:cast-entry'));
  }
  function chooseStarter(kit: StarterKitId, payload?: string) {
    if (!session.pendingStarter || !session.isDungeon()) return false;
    if (!applyKit(kit,payload)) return false;
    closeStarter();
    hud.onboarding.start();
    session.runOptions = {
      ...session.runOptions, starterKit: kit, starterPayload: payload, chooseKit: false, recordPlaytest: true,
    };
    telemetry.begin();
    protectEntry();
    hud.wizardHUD.sync();
    if (session.paused) actions.toggle();
    return true;
  }
  function setDungeonAmbient() {
    const dark =
      session.isDungeon() && session.dungeon.run.mutatorIds.includes('PERPETUAL_DARKNESS');
    view.ambient.disabled = dark;
    view.ambient.value = String(Math.round(session.dungeon.ambient * 100));
    view.lightingUI();
    audio.resetContext();
  }
  function updateRecords() {
    const r = readRunRecords();
    hud.hub.setRecords(r.bestAbyssDepth, r.cleanWins);
  }
  function enterDepth(preserveStructures = false) {
    const d=session.dungeon;
    bindCampaign(d,toast);
    const daily=d.run.campaign?.daily;
    dailyNotice.hidden=!daily;
    dailyNotice.textContent=daily ? 'DAILY · '+daily.date+(daily.official?'':' · PRACTICE') : '';
    document.body.classList.toggle('daily-run',!!daily);
    debrief.replaceChildren();
    hud.hub.setSandboxed(session.dungeon.run.isSandboxed);
    hud.hub.setMutators(session.dungeon.run.mutatorIds);
    updateRecords();
    setDungeonAmbient();
    view.invalidateScene(false, preserveStructures);
    actions.showWorldState();
    hud.wizardHUD.sync();
    hud.dungeonHUD.update();
    hud.hint.textContent = runHint;
    // Continue may re-enter a pending reward; do not advance the clock behind its modal.
    const frozenChoice = preserveStructures && d.run.state === 'ascend';
    if (!session.pendingStarter && session.paused !== frozenChoice) actions.toggle();
    showIntro(d,preserveStructures);
  }
  function enterPortal() {
    if (session.pendingStarter || !session.isDungeon()) return;
    const d = session.dungeon, before = d.tower, world = session.sim.world;
    const layout = d.layout, floor = d.run.floor;
    const player = d.wizard.player;
    const valve = d.biomeContraptions?.nearPressure(player.x + 3, player.y + 6);
    if (!faradayTarget(d) && !d.gear.nearby?.beacon && !d.overExit && d.chestNearby < 0 && !d.nearContract && !valve &&
        !nearestChain(d) && !nearestEvent(d) && nearbyStation(d) && hud.openRigging()) return;
    if (!d.enter()) return;
    const changed = before !== d.tower || layout !== d.layout || floor !== d.run.floor ||
      world !== session.sim.world || d !== session.dungeon;
    if (changed && d.run.state === 'playing') enterDepth();
    if (session.dungeon.run.state === 'rest') audio.sound.stinger('holy');
    if (session.dungeon.run.state === 'victory')
      audio.sound.stinger('victory');
    if (session.dungeon.run.state !== 'playing' && !session.paused) actions.toggle();
    // Ordinary pickup/use does not end a held movement or cast gesture.
    // Only an actual scene/state transition or modal takes ownership away from gameplay.
    if (changed || session.paused || !session.isDungeon() || d.run.state !== 'playing' ||
        document.querySelector('dialog[open]')) protectEntry();
    hud.wizardHUD.sync();
    hud.dungeonHUD.update();
    audio.flushAudio(performance.now(), false);
  }
  function beginRun(seed: string, repeat = false) {
    startRoguelike(seed, repeat ? session.runOptions : hud.dungeonHUD.readMode());
  }
  function validatePlan(biome?: string, mutators?: readonly string[]) {
    if (biome !== undefined && !BIOME_IDS.includes(biome as BiomeId))
      throw new RangeError('未知生态：' + biome);
    if (
      mutators !== undefined &&
      (!Array.isArray(mutators) || mutators.some((id) => !MUTATOR_IDS.includes(id as MutatorId)))
    )
      throw new RangeError('未知环境异变。');
  }
  async function resumeSaved(bytes: Uint8Array) {
    if (!session.isMenu()) return false;
    const frame = await restoreDungeonFrame(bytes);
    if (!session.isMenu()) return false;
    const cues = {
      scroll: session.dungeon.onScrollPicked, audio: session.dungeon.onAudioCue,
      warning: session.wizard.player.onDangerCue, kill: session.dungeon.enemies.onKill,
      structure: session.structures.onSound,
    };
    actions.transition('ROGUELIKE');
    session.installDungeon(frame.sim, frame.structures, frame.d);
    hud.wizardHUD.bind(frame.d.wizard);
    hud.dungeonHUD.bind(frame.d);
    hud.puzzleHUD.manager = session.puzzle;
    frame.d.onScrollPicked = cues.scroll;
    frame.d.onAudioCue = cues.audio;
    frame.d.enemies.onKill = cues.kill;
    frame.d.wizard.player.onDangerCue = cues.warning;
    frame.structures.onSound = cues.structure;
    session.actorWake.restore(frame.sim.world, frame.actorWake.positions);
    session.lore.restore(frame.lore, frame.d.tower);
    session.runDiscoveries.clear();
    for (const id of frame.discoveries) session.runDiscoveries.add(id);
    session.runOptions = frame.options;
    session.lastSeed = hud.dungeonHUD.seed.value = frame.d.run.seed;
    session.requestedIgnition = frame.requestedIgnition;
    session.pendingStarter = false;
    frame.d.wizard.stop();
    hud.preset.value = '8';
    hud.wizardHUD.visible(true);
    hud.wizardHUD.setRun(frame.d.run);
    hud.dungeonHUD.visible(true);
    ui.canvas.setAttribute('aria-label', t('肉鸽地牢画布：已继续存档'));
    hud.labRun.textContent = t('开始下潜');
    hud.extra.hidden = true;
    events.clearTotals();
    enterDepth(true);
    protectEntry();
    return true;
  }
  async function startRoguelike(seed = DEFAULT_DUNGEON_SEED, options: StartRunOptions = {}): Promise<PublicState> {
    const daily=options.daily ? dailyPlan() : undefined;
    const bonuses=metaBonuses();
    if (daily) {
      if (!bonuses.daily) throw new RangeError('Daily challenge locked');
      seed=daily.seed;
      options={daily:true,starterKit:daily.starterKit,mutatorIds:[daily.mutation]};
    } else if (options.heat) {
      if (!bonuses.heat) throw new RangeError('Heat challenge locked');
      seed=seed||'HEAT-'+crypto.randomUUID().slice(0,8);
      options={heat:options.heat,mutatorIds:[options.heat],starterKit:'oil'};
    }
    if (typeof seed !== 'string') throw new TypeError('种子须为文本。');
    validatePlan(options.biomeId, options.mutatorIds);
    if (options.starterKit && isArchetype(options.starterKit) &&
      !isArchetypeUnlocked(options.starterKit,session.compendium.count,session.compendium.bossDefeated))
      throw new RangeError('尚未解锁该职业。');
    if (options.starterKit !== undefined && options.starterKit !== 'RANDOM' &&
      !isStarterKit(options.starterKit) && !isArchetype(options.starterKit))
      throw new RangeError('未知起始配装。');
    if (!daily && isStarterKit(options.starterKit) &&
        !metaBonuses(options.unlockAllForLab).kits.includes(options.starterKit))
      throw new RangeError('Starter kit locked');
    if (options.starterPayload !== undefined && !ELEMENT_IDS.some(id => id === options.starterPayload))
      throw new RangeError('未知起始载体。');
    actions.transition('ROGUELIKE');
    session.lore.start(seed);
    session.runOptions = { ...options };
    session.runDiscoveries.clear();
    hud.preset.value = '8';
    const install = session.dungeon.prepareStart(seed, {
      ...options,
      large: true,
      direct: options.direct ?? options.abyss ?? false,
    });
    try {
      const floor = await prepareFloor(session);
      if (!floor) return gameState(session);
      const id=crypto.randomUUID();
      const begin=()=>beginCampaign(session.dungeon,id,daily?.date);
      if (daily && navigator.locks) await navigator.locks.request('cinder.daily.slot.v1',begin);
      else begin();
      install(floor);
    } catch (error) {
      actions.enterMenu();
      hud.hint.textContent = String(error);
      throw error;
    }
    session.pendingStarter = !!options.chooseKit;
    if (options.unlockAllForLab) session.dungeon.run.debugAssisted=true;
    readyStarter(session.dungeon);
    if (!session.pendingStarter && (options.starterKit || options.starterPayload))
      applyKit(options.starterKit ?? 'oil', options.starterPayload);
    if (!session.pendingStarter) hud.onboarding.start();
    session.lastSeed = hud.dungeonHUD.seed.value = session.dungeon.run.seed;
    hud.wizardHUD.visible(true);
    hud.wizardHUD.setRun(session.dungeon.run);
    hud.dungeonHUD.visible(true);
    ui.canvas.setAttribute('aria-label', t('肉鸽地牢画布：移动、喷气和施法'));
    hud.labRun.textContent = t('开始下潜');
    hud.extra.hidden = true;
    events.clearTotals();
    enterDepth();
    if (session.pendingStarter) picker.show(session.compendium.count,session.compendium.bossDefeated,unlocked().kits);
    else { protectEntry(); telemetry.begin(); }
    ui.get('controlHelp').textContent =
      t('A/D 移动 · W / 空格喷气 · Shift 翻滚 · E / ↓ 交互 · Tab 沙盒 · Esc 暂停 · M 静音');
    actions.showWorldState();
    return gameState(session);
  }
  bindAbyssShortcut(() => startRoguelike(hud.randomSeed(), { direct: true, starterKit: 'oil' }));
  session.lore.onTruth = () => {
    const d = session.dungeon;
    if (!d.run.reachExit(d.wizard.player)) return;
    settleParts(d);
    finishRun();
  };
  function finishRun() {
    const again = () => startRoguelike(hud.randomSeed(), { starterKit: 'oil', chooseKit: false });
    if (!playEnding(session.dungeon, again, actions.enterMenu, () => hud.onward(true))) return;
    protectEntry();
    session.lore.ending('core');
    try {
      localStorage.setItem(
        'mininoita:last-core-run',
        JSON.stringify(session.dungeon.run.summary(session.wizard.wands)),
      );
    } catch {}
    hud.dungeonHUD.update();
    updateRecords();
  }
  function jumpDepth(depth: number, biomeId?: string, ids?: string[], cathedral = false, fixture?: LandmarkId) {
    if (session.isDungeon() && isDaily(session.dungeon.run)) return gameState(session);
    if (!Number.isInteger(depth) || depth < 1 || depth > 10000)
      throw new RangeError('深度必须是 1–10000 的整数。');
    const native = biomeId && habitats[nativeIndex(session.dungeon.run.seed,depth)]?.[0]===biomeId;
    validatePlan(native ? undefined : biomeId, ids);
    closeStarter();
    if (!session.isDungeon()) {
      actions.transition('ROGUELIKE');
      session.dungeon.large = false;
      // Initialize the requested floor directly. Do not allocate an intermediate large world.
      session.dungeon.run.start(session.lastSeed);
      session.lore.start(session.lastSeed);
      session.runOptions = { large: true };
      hud.labRun.textContent = t('开始下潜');
      hud.extra.hidden = true;
      events.clearTotals();
      hud.dungeonHUD.seed.value = session.lastSeed;
      ui.canvas.setAttribute('aria-label', t('肉鸽地牢画布：移动、喷气和施法'));
      ui.get('controlHelp').textContent =
        t('A/D 移动 · W / 空格喷气 · Shift 翻滚 · E / ↓ 交互 · Tab 沙盒 · Esc 暂停 · M 静音');
    }
    hud.preset.value = '8';
    if (cathedral) session.dungeon.jumpToBoss();
    else session.dungeon.jump(depth, native ? undefined : biomeId, ids, fixture, !!native);
    hud.wizardHUD.visible(true);
    hud.wizardHUD.setRun(session.dungeon.run);
    hud.dungeonHUD.visible(true);
    enterDepth();
    return gameState(session);
  }
  function toggleRunMutator(id: string) {
    if (!session.isDungeon() || isDaily(session.dungeon.run) || !session.sandboxTools.toggleMutator(id)) return;
    hud.hub.setMutators(session.dungeon.run.mutatorIds);
    hud.hub.setSandboxed(session.dungeon.run.isSandboxed);
    setDungeonAmbient();
    view.invalidateLighting();
  }

  return {
    setDungeonAmbient,
    closeStarter,
    chooseStarter,
    enterDepth,
    enterPortal,
    beginRun,
    startRoguelike,
    resumeSaved,
    finishRun,
    jumpDepth,
    jumpToBoss: () => jumpDepth(4, undefined, undefined, true),
    toggleRunMutator,
  };
}
export type RunMode = ReturnType<typeof createRunMode>;
