import { noteHydrogenFlash } from '../gameplay/meta/CombatWitness';
import { t } from '../i18n/messages';
import { bindSensory, type SensoryKind } from './SensoryDirector';
import { HYDROGEN } from '../core/materials';
import { observationCode, type PhysicalEventRing } from '../core/PhysicalObservations';
import type { GameSession } from './GameSession';
import { SoundEngine, type AudioFrame } from '../audio/SoundEngine';
import { bindAudioControls, setAudioReadout } from '../ui/AudioControls';
import { createAudioEnvironment } from './AudioEnvironment';
import { LandmarkListener, SecretDoorListener, storyCue, type CueReason } from '../audio/StoryMusic';
import { cueInfo, MUSIC_LIBRARY } from '../audio/MusicAlbum';
import type { TrackId } from '../audio/ScoreLibrary';
import type { ScoreScene } from '../audio/MusicEngine';
import { hard } from '../gameplay/EnemyTerrain';
import { deathEpitaphId } from '../lore/DeathEpitaph';
import type { Enemy } from '../gameplay/EnemyBody';
import { readThreat } from '../gameplay/DungeonAudioCues';
import { MaterialAudioFrame } from '../audio/MaterialAudioFrame';
import * as ui from '../ui/HUD';
/** Aggregates fixed-tick audio events and flushes them once per rendered frame; wall-clock times are milliseconds. */
export function createGameAudio(session: GameSession) {
  const noMutators: readonly string[] = [];
  const sound = new SoundEngine();
  const musicScene: ScoreScene = {};
  const landmark=new LandmarkListener(),door=new SecretDoorListener();
  const blocked=(x:number,y:number)=>hard(session.sim,x,y);
  const sensory = bindSensory(session);
  let lastAccent = -100, lastBoss: object | undefined, lastBossPhase = 0;
  function offer(kind: SensoryKind, x: number, y: number, level = 1) {
    const tick = session.sim.ticks;
    if (!sensory.emit(tick, kind, x, y, level)) return;
    const f = sensory.image, v = session.viewport;
    if (session.isDungeon() && f.tick === tick && tick !== lastAccent && f.strength > .46 &&
      f.x >= v.x - 32 && f.x <= v.x + v.width + 32 && f.y >= v.y - 32 && f.y <= v.y + v.height + 32) {
      lastAccent = tick;
      session.dungeon.juice.impact('blast', f.x, f.y, 13 + f.strength * 14);
    }
  }
  const environment = createAudioEnvironment(session, sound, offer);
  session.structures.onSound = offer;
  let preview: { trackId?: TrackId; cueId?:string; intensity: number; underwater: boolean } | undefined;
  let previewRevision = 0;
  session.wizard.player.onDangerCue = cue => {
    const p = session.wizard.player;
    sound.warning(cue,p.x,p.y);
  };
  session.dungeon.enemies.onKill = (kind,x,y,cause) => {
    if (cause) offer(cause,x,y,.8);
    pulse(.6);
    if (kind === 'kill') sound.kill(x,y);
    else sound.signature(kind,x,y);
  };
  session.dungeon.onAudioCue = (cue,x,y) => {
    if (cue === 'essence') sound.essence(session.dungeon.run.ascension.charge);
    else if (cue === 'coilChord' || cue === 'coreChord') sound.sensoryVoice(cue, x ?? 0, y ?? 0, .85);
    else if (cue === 'reloadRig') sound.sensoryVoice('rigClick', x ?? 0, y ?? 0, .75);
    else if (cue === 'dash') {
      audioFrame.dashCount = (audioFrame.dashCount ?? 0) + 1;
      audioFrame.dashX = x; audioFrame.dashY = y;
    } else if (cue === 'chest') {
      audioFrame.chestCount = (audioFrame.chestCount ?? 0) + 1;
      audioFrame.chestX = x; audioFrame.chestY = y;
    }
    else if (cue === 'chain' || cue === 'slam') {
      pulse(1);
      offer('crush',x ?? 0,y ?? 0,1);
      sound.signature('chain',x,y);
    } else if (cue === 'bossDefeat') {
      offer('boss',x ?? 0,y ?? 0);
      sound.stinger('victory');
    } else if (cue === 'heavy') sound.hitStop(x,y);
    else offer(cue,x ?? 0,y ?? 0);
  };
  const materialSampler=new MaterialAudioFrame();
  let soundBurn = 0,
    soundHiss = 0,
    pendingPulse = 0,
    sampleScoreAt = -Infinity,
    lastHealth = 100;
  function pulse(strength: number) { pendingPulse = Math.max(pendingPulse,strength); }
  const reading = {eliteCount:0,enemyCount:0,nearestEnemy:Infinity,hit:false};
  const hits = new WeakMap<Enemy,number>();
  let scoreThreat = 0,
    scoreChaos = 0,
    scoreContext = -1;
  const soundEventKeys = [
    'explosionCount',
    'sparkCount',
    'explosionRadius',
    'dashCount',
    'iceMeltCount',
    'iceBreakCount',
    'crystalBreakCount',
    'woodBreakCount',
    'chestCount',
  ] as const;
  const audioFrame: AudioFrame = {
    burningCount: 0,
    explosionCount: 0,
    vaporizeCount: 0,
    acidDissolveCount: 0,
    sparkCount: 0,
    explosionRadius: 0,
    dashCount: 0,
    iceMeltCount: 0,
    iceBreakCount: 0,
    crystalBreakCount: 0,
    woodBreakCount: 0,
    chestCount: 0,
  };
  const soundStatus = ui.get('soundStatus');
  const getMusicLibrary=()=>MUSIC_LIBRARY;
  bindAudioControls(sound.mixer,{getMusicLibrary,previewMusicCue,returnToAutoMusic});
  function reportAudio() {
    return {
      state: sound.state,
      track: sound.music.snapshot(),
      bgmVolume: sound.mixer.bgmVolume,
      sfxVolume: sound.mixer.sfxVolume,
      uiVolume: sound.mixer.uiVolume,
      muted: sound.mixer.muted,
      renderedEvents: sound.renderedEvents, sensoryDropped: sensory.drops,
    };
  }
  function showAudio() {
    if (!soundStatus) return;
    let label =
      sound.state === 'running'
        ? t('声音已启用')
        : sound.state === 'unavailable'
          ? t('当前浏览器不支持声音')
          : sound.state === 'suspended'
            ? t('点一下启用声音')
            : t('首次交互后启用声音');
    if (sound.mixer.muted) label = t('已静音');
    if (soundStatus.textContent !== label) soundStatus.textContent = label;
    soundStatus.dataset.events = String(sound.renderedEvents);
    const track = sound.music;
    setAudioReadout(track.trackId,track.tempo,track.currentLayer,track.source,track.cueTitle);
  }
  function awakeAudio() {
    if (sound.state !== 'running')
      void sound.unlock().then(() => {
        showAudio();
        updateScore(performance.now(), true);
      });
  }
  document.addEventListener('pointerdown', awakeAudio, true);
  document.addEventListener('keydown', awakeAudio, true);
  function updateScore(now: number, forced = false) {
    const rogue = session.isDungeon(),
      rest =
        rogue && (session.dungeon.run.state === 'rest' || session.dungeon.run.state === 'choice');
    const quiet =
      session.pausedByMenu ||
      document.hidden ||
      (session.paused && (!session.isPuzzle() || session.puzzle.elapsed > 0));
    const sample = forced || now >= sampleScoreAt + 120;
    if (sample) {
      sampleScoreAt = now;
      let near = 0;
      if (rogue && !rest && !quiet) {
        const p = session.wizard.player;
        const v = session.viewport;
        readThreat(session.dungeon.enemies.audioTargets,p.x+p.width/2,p.y+p.height/2,v,session.sim,reading,hits);
        if (reading.hit) pulse(.58);
        near = Math.min(1,reading.enemyCount*.07 + Math.max(0,1-reading.nearestEnemy/150)*.55);
      } else {
        reading.eliteCount = reading.enemyCount = 0; reading.nearestEnemy = Infinity;
      }
      scoreThreat += (near - scoreThreat) * (near > scoreThreat ? 0.64 : 0.29);
      const e = session.sim.frameEvents,
        chaos = Math.min(
          1,
          (e.burningCount * 0.8 +
            e.vaporizeCount * 1.2 +
            e.sparkCount * 2 +
            e.explosionCount * 40 +
            session.sim.particles.count * 0.65) /
            150,
        );
      scoreChaos += (chaos - scoreChaos) * 0.34;
    }
    const key = (rogue ? 1 : 0) | (quiet ? 2 : 0) | (rest ? 4 : 0);
    if (!sample && scoreContext === key) return;
    scoreContext = key;
    const mutators = rogue ? session.dungeon.run.mutatorIds : noMutators;
    musicScene.underwater = environment.scene(rest,!quiet && !rest,preview?.underwater);
    const p = session.wizard.player, phase = environment.nearbyBoss()?.phase;
    musicScene.enemyCount = reading.enemyCount;
    musicScene.nearestEnemy = reading.nearestEnemy;
    musicScene.mode = session.mode;
    musicScene.paused = quiet && !preview;
    musicScene.rest = rest;
    musicScene.biomeId = rogue ? session.dungeon.run.biomeId : undefined;
    musicScene.depth = rogue ? session.dungeon.run.floor : 1;
    musicScene.mutators = mutators;
    musicScene.combat = quiet || rest ? 0 : scoreThreat;
    musicScene.hp = rogue ? p.hp / p.maxHp : 1;
    musicScene.chaos = scoreChaos;
    musicScene.bossPhase = preview && (preview.trackId||preview.cueId) === 'boss_crucible' ?
      (preview.intensity >= 0.85 ? 3 : preview.intensity >= 0.55 ? 2 : 1) : phase;
    musicScene.combatEvent = quiet || rest || preview ? 0 : pendingPulse;
    pendingPulse = 0;
    musicScene.trackId = preview?.trackId;
    const run=session.dungeon.run,plaque=rogue?session.lore.plaqueMusic(now):undefined;
    const ending=rogue?session.lore.finalMusic(now):undefined;
    const inLandmark=landmark.sample(rogue?session.dungeon.tower?.landmark:undefined,p.x+p.width/2,p.y+p.height/2);
    const secret=door.sample(rogue?session.dungeon.tower?.secretWall:undefined,p.x,p.y,now,blocked);
    const reason:CueReason=preview?'preview':!rogue?'portal':p.dead?'death':phase?'boss':
      ending==='core'?'ending':rest?'sanctum':plaque?'plaque':ending==='abyss'?'abyss':reading.eliteCount?'elite':
      secret?'secret':inLandmark?'landmark':mutators.includes('PERPETUAL_DARKNESS')?'night':
      run.floor>=5?'depth':'biome';
    musicScene.cueReason=reason;
    musicScene.cueId=preview?preview.cueId:storyCue(run.biomeId,reason,run.floor,phase,session.mode);
    if(reason==='death'){
      const id=deathEpitaphId(p.lastDamageSource,p.causalChain);
      musicScene.deathColor=id==='STRUCTURAL_COLLAPSE'||id==='RIGID_CRUSH'?'stone':
        id==='FIRE_BURN'||id==='BACKDRAFT'?'ember':run.floor>=5?'abyss':'still';
    }else musicScene.deathColor=undefined;
    musicScene.intensity = preview?.intensity;
    sound.music.setScene(musicScene);
  }
  function clearAudioEvents() {
    audioFrame.burningCount = audioFrame.vaporizeCount = audioFrame.acidDissolveCount = 0;
    for (const key of soundEventKeys) audioFrame[key] = 0;

  }
  function playSensory(kind: SensoryKind, voice: import('../audio/SfxMaterials').SfxKind,
    x: number, y: number, strength: number) {
    if (kind === 'stress' || kind === 'collapse' || kind === 'splash') {
      sound.structureCue(kind,x,y,strength);
    } else if (kind === 'backdraft') sound.backdraftWave(x,y);
    else if (kind === 'pressure') sound.pressureBurst(x,y);
    else if (sound.sensoryVoice(voice,x,y,strength) &&
      (kind === 'boss' || kind === 'bossPhase' || kind === 'crush' || kind === 'rail' || kind === 'hydrogen')) {
      sound.mixer.triggerImpactDuck(strength * .82, undefined, true);
    }
  }
  function flushAudio(now: number, ticked: boolean) {
    environment.listener();
    updateScore(now);
    if (session.paused || document.hidden) {
      soundBurn = soundHiss = 0;
    } else if (ticked) {
      soundBurn = audioFrame.burningCount;
      soundHiss = audioFrame.vaporizeCount + audioFrame.acidDissolveCount;
    }
    // The live menu uses a deliberately quieter physical ambiance than the labs.
    audioFrame.burningCount = session.isMenu() ? soundBurn * 0.1 : soundBurn;
    audioFrame.vaporizeCount = session.isMenu() ? soundHiss * 0.035 : soundHiss;
    audioFrame.acidDissolveCount = 0;
    // The looping title tableau is not a combat scene. Keep only the two sustained ambient beds.
    const quietEffects = document.hidden || session.isMenu();
    if (quietEffects) for (const key of soundEventKeys) audioFrame[key] = 0;
    sound.update(audioFrame);
    if (!quietEffects) sensory.drain(playSensory);
    else sensory.clear();
    clearAudioEvents();
  }

  function reset() {
    sound.resetScene();
    environment.reset(); sensory.reset(); lastAccent = -100; lastBoss = undefined;
    previewRevision++;
    preview = undefined;
    soundBurn = soundHiss = 0;
    scoreContext = -1;
    sampleScoreAt = -Infinity;
    pendingPulse = 0;
    lastHealth = 100;
    scoreThreat = scoreChaos = 0;
    clearAudioEvents();
  }
  function resetContext() {
    scoreContext = -1;
  }
  function afterCombat(castBefore: number) {
    const p = session.wizard.player, w = session.wizard.wands;
    const b = session.isDungeon() ? session.dungeon.boss : undefined;
    if (b !== lastBoss) { lastBoss = b; lastBossPhase = b?.phase ?? 0; }
    else if (b && b.phase !== lastBossPhase) {
      lastBossPhase = b.phase;
      if (!b.dead) offer('bossPhase', b.x, b.y);
    }
    if (castBefore !== w.casts) {
      sound.element(w.slots[w.selected].projectile,p.x,p.y);
      pulse(.14);
    }
    if (p.hp < lastHealth) {
      sound.element('hit',p.x,p.y);
      pulse(.58);
    }
    environment.movement();
    lastHealth = p.hp;
  }
  function onPhysical(q: PhysicalEventRing, k: number) {
    if (q.kinds[k] === observationCode.afterIgnition && q.cause[k] === HYDROGEN) {
      noteHydrogenFlash(session.sim,q.x[k],q.y[k]);
      offer('hydrogen', q.x[k], q.y[k], .92);
    }
  }
  function sampleMaterial() {
    environment.physics();
    session.sim.world.observations.forEach(onPhysical);
    materialSampler.sample(session.sim,audioFrame);
    const e = session.sim.frameEvents;
    audioFrame.burningCount = Math.max(audioFrame.burningCount, e.burningCount);
    audioFrame.explosionCount += e.explosionCount;
    audioFrame.vaporizeCount += e.vaporizeCount;
    audioFrame.acidDissolveCount += e.acidDissolveCount;
    audioFrame.sparkCount += e.sparkCount;
    if (e.burningCount) {
      audioFrame.burnX = session.sim.chemistry.burnX; audioFrame.burnY = session.sim.chemistry.burnY;
    }
    if (e.vaporizeCount || e.acidDissolveCount) {
      audioFrame.vaporX = session.sim.chemistry.vaporX; audioFrame.vaporY = session.sim.chemistry.vaporY;
    }
    if (e.sparkCount) {
      audioFrame.sparkX = session.sim.chemistry.sparkX;
      audioFrame.sparkY = session.sim.chemistry.sparkY;
    }
    audioFrame.explosionRadius = Math.max(audioFrame.explosionRadius, e.explosionRadius);
    if (e.explosionCount) {
      pulse(1);
      audioFrame.explosionX = session.sim.explosions.centerX;
      audioFrame.explosionY = session.sim.explosions.centerY;
    }
  }

  async function setMusicState(trackId: TrackId, intensity: number, underwater: boolean) {
    if (trackId !== 'mines' && trackId !== 'frozen_crystal' &&
      trackId !== 'boss_crucible' && trackId !== 'sanctum') throw new RangeError('未知曲目。');
    if (!Number.isFinite(intensity) || intensity < 0 || intensity > 1 || typeof underwater !== 'boolean')
      throw new RangeError('试听强度须在 0–1，水下状态须为布尔值。');
    previewRevision++;
    preview = {trackId,intensity,underwater};
    await sound.unlock();
    updateScore(performance.now(),true);
    showAudio();
    return sound.music.snapshot();
  }
  async function previewMusicCue(id:string,intensity=0.62){
    if(!cueInfo(id)||!Number.isFinite(intensity)||intensity<0||intensity>1)return false;
    const revision=++previewRevision;
    await sound.unlock();
    if(revision!==previewRevision||sound.state!=='running')return false;
    preview={cueId:id,intensity,underwater:false};
    updateScore(performance.now(),true);showAudio();return true;
  }
  function returnToAutoMusic(){
    previewRevision++;
    preview=undefined;updateScore(performance.now(),true);showAudio();
  }
  async function testSfxCombo(type: Parameters<SoundEngine['testSfxCombo']>[0],count: number) {
    await sound.unlock();
    return sound.testSfxCombo(type,count);
  }

  return {
    reset,
    resetContext,
    afterCombat,
    sampleMaterial,
    sound,
    flushAudio,
    showAudio,
    updateScore,
    reportAudio,
    setMusicState,
    getMusicLibrary,previewMusicCue,returnToAutoMusic,
    testSfxCombo,
  };
}
export type GameAudio = ReturnType<typeof createGameAudio>;
