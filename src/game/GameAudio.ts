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
  const environment = createAudioEnvironment(session,sound);
  const structureKinds = ['stress','collapse','splash'] as const;
  const structureEvents = structureKinds.map(() => ({x:0,y:0,strength:0,score:0}));
  session.structures.onSound = (kind,x,y,strength) => {
    const event = structureEvents[kind==='stress'?0:kind==='collapse'?1:2], view = session.viewport;
    const d = ((x-view.x-view.width/2)**2+(y-view.y-view.height/2)**2)/view.width**2;
    const score = d < 1.32**2 ? strength/(1+3*d) : 0;
    if(score > event.score){event.x=x;event.y=y;event.strength=strength;event.score=score;}
  };
  let preview: { trackId?: TrackId; cueId?:string; intensity: number; underwater: boolean } | undefined;
  let previewRevision = 0;
  session.wizard.player.onDangerCue = cue => {
    const p = session.wizard.player;
    sound.warning(cue,p.x,p.y);
  };
  session.dungeon.enemies.onKill = (kind,x,y) => {
    pulse(.6);
    if (kind === 'kill') sound.kill(x,y);
    else sound.signature(kind,x,y);
  };
  session.dungeon.onAudioCue = (cue,x,y) => {
    if (cue === 'dash') {
      audioFrame.dashCount = (audioFrame.dashCount ?? 0) + 1;
      audioFrame.dashX = x; audioFrame.dashY = y;
    } else if (cue === 'chest') {
      audioFrame.chestCount = (audioFrame.chestCount ?? 0) + 1;
      audioFrame.chestX = x; audioFrame.chestY = y;
    }
    else if (cue === 'chain' || cue === 'slam') {
      pulse(1);
      sound.signature('chain',x,y);
      sound.hitStop(x,y);
    } else if (cue === 'bossDefeat') sound.stinger('victory');
    else sound.hitStop(x,y);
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
  const musicToggle = document.getElementById('musicToggle') as HTMLButtonElement | null;
  if (musicToggle)
    musicToggle.onclick = () => {
      sound.music.enabled = !sound.music.enabled;
      musicToggle.setAttribute('aria-pressed', String(sound.music.enabled));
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
      muted: sound.mixer.muted,
      renderedEvents: sound.renderedEvents,
    };
  }
  function showAudio() {
    if (!soundStatus) return;
    let label =
      sound.state === 'running'
        ? '声音已启用'
        : sound.state === 'unavailable'
          ? '当前浏览器不支持声音'
          : sound.state === 'suspended'
            ? '点一下启用声音'
            : '首次交互后启用声音';
    if (sound.mixer.muted) label = '已静音';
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
    musicScene.hp = rogue ? p.hp / 100 : 1;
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
    for (const event of structureEvents) event.score = 0;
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
    if (document.hidden) for (const key of soundEventKeys) audioFrame[key] = 0;
    sound.update(audioFrame);
    if (!document.hidden) for(let i=0;i<structureKinds.length;i++){
      const a=structureEvents[i];
      if(a.score>0)sound.structureCue(structureKinds[i],a.x,a.y,a.strength);
    }
    clearAudioEvents();
  }

  function reset() {
    sound.resetScene();
    environment.reset();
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
    const p = session.wizard.player, w = session.wizard.wands, now = performance.now();
    if (castBefore !== w.casts) {
      sound.element(w.slots[w.selected].projectile,p.x,p.y);
      pulse(.14);
    }
    if (p.hp < lastHealth) {
      sound.element('hit',p.x,p.y);
      pulse(.58);
    }
    environment.movement(now);
    lastHealth = p.hp;
  }
  function sampleMaterial() {
    environment.physics();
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
