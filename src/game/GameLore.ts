import { PhysicalBoss } from '../gameplay/PhysicalBoss';
import { recordWitness } from '../lore/Investigation';
import { BossDramaOverlay } from '../ui/BossDramaOverlay';
import { nextDrama, speaker, type DramaMemory } from '../gameplay/bosses/BossDramaScript';
import type { BiomeId } from '../gameplay/Biomes';
import { LoreArchive } from '../lore/LoreArchive';
import { LoreDirector, type LoreCheckpoint } from '../lore/LoreDirector';
import { LANDMARK_PLAQUES } from '../lore/LoreData';
import { nearLandmarkPlaque } from '../lore/LandmarkPlaque';
import { LoreOverlay } from '../ui/LoreOverlay';
import type { GameSession } from './GameSession';
import { lessonFor } from '../gameplay/DungeonLesson';
import type { TowerLayout } from '../gameplay/TowerGen';

const motion=new Set(['KeyA','KeyD','KeyW','KeyS','Space','ArrowLeft','ArrowRight','ArrowUp',
  'ArrowDown','ShiftLeft','ShiftRight']);

export class GameLore {
  readonly archive=new LoreArchive();
  readonly director=new LoreDirector();
  private readBiome?:BiomeId;
  private readUntil=0;
  private endingMusic?:'core'|'abyss';
  private endingUntil=0;
  plaqueMusic(now:number){return now<this.readUntil||this.overlay?.plaqueOpen?this.readBiome:undefined;}
  finalMusic(now:number){return now<this.endingUntil?this.endingMusic:undefined;}
  private overlay?:LoreOverlay;
  private tower:TowerLayout|null=null;
  constructor(private readonly session:GameSession) {}
  onTruth?: () => void;
  private drama?: BossDramaOverlay;
  get dramaFrozen() { return !!this.drama?.frozen; }
  mount(host:HTMLElement) {
    this.overlay = new LoreOverlay(host);
    this.drama = new BossDramaOverlay(host);
  }
  private bindClues() {
    this.session.dungeon.onClue = text => {
      this.drama?.show(text, false);
      document.dispatchEvent(new Event('cinder:clue'));
    };
  }
  start(seed:string) {
    this.leave();
    this.director.startRun(seed);
  }
  leave() {
    this.drama?.clear();
    this.tower=null;this.readBiome=undefined;this.readUntil=this.endingUntil=0;this.endingMusic=undefined;
    this.overlay?.clear();
  }
  restore(state: LoreCheckpoint, tower: TowerLayout | null) {
    this.leave();
    this.director.restore(state);
    this.tower = tower;
    this.bindClues();
  }
  ending(which:'core'|'abyss') {
    this.drama?.clear();
    this.overlay?.clear();
    if(this.endingMusic!==which){
      this.endingMusic=which;this.endingUntil=which==='core'?Infinity:performance.now()+12000;
    }
    this.director.ending(which);
  }
  private syncFloor() {
    const s=this.session,d=s.dungeon;
    if(!s.isDungeon()||s.pendingStarter||!d.tower||d.tower===this.tower)return;
    this.tower=d.tower;this.readBiome=undefined;this.readUntil=0;
    this.overlay?.clear();
    this.drama?.clear();
    this.bindClues();
    this.director.enter(d.tower.biomeId,d.run.floor);
  }
  step() {
    const s=this.session,d=s.dungeon;
    if(!s.isDungeon()||s.pendingStarter||d.run.state!=='playing')return;
    this.syncFloor();
    const w=s.sim.world,p=s.wizard.player,g=w.depthGradient;
    if(g){
      const y=Math.max(0,Math.min(w.height-1,Math.floor(p.y+p.height/2)));
      this.director.sample(g.temperature[y],g.oxygen[y],g.pressure[y]);
    }
    const b = d.boss;
    if (b?.dead && 'reconstruction' in b && b.reconstruction && !p.dead) {
      this.onTruth?.();
      return;
    }
    if (b && d.tower) {
      const id = speaker(b instanceof PhysicalBoss, 'variantId' in b ? b.variantId : undefined);
      const memory: TowerLayout & DramaMemory = d.tower;
      memory.dramaMask??=1;
      const beat = nextDrama(memory, id, b.hp, b.maxHp, b.phase === 4 && !b.dead);
      if (beat) {
        this.drama?.show(beat.line);
        d.onAudioCue?.(beat.cue, p.x, p.y);
      }
    }
  }
  plaqueAvailable() { return Boolean(this.available()); }
  private available() {
    const s=this.session,d=s.dungeon,p=s.wizard.player,mark=d.tower?.plaque;
    return s.isDungeon() && !s.pausedByMenu && !s.pendingStarter && d.run.state==='playing' && !p.dead &&
      mark && nearLandmarkPlaque(mark,p.x+p.width/2,p.y+p.height/2) &&
      !d.overExit && d.chestNearby<0 && !d.nearContract && !d.gear.nearby ? mark : undefined;
  }
  frame(now:number){
    const s=this.session,overlay=this.overlay;
    if(!overlay||!s.isDungeon()||s.pendingStarter)return;
    if(s.pausedByMenu){overlay.prompt(false);if(overlay.plaqueOpen)overlay.closePlaque();return;}
    this.syncFloor();
    const d=s.dungeon,p=d.wizard.player,spawn=d.layout.spawn;
    if(d.run.floor===1)
      overlay.entrance(d.run.state==='playing' && Math.hypot(spawn.x-p.x,spawn.y-p.y)<80,!!lessonFor(d),now);
    const mark=this.available();
    if(!mark&&overlay.plaqueOpen)overlay.closePlaque();
    overlay.prompt(Boolean(mark)&&!overlay.plaqueOpen);
    if(overlay.plaqueOpen)this.readUntil=now+7500;
    overlay.tick(this.director,now);
  }
  key(code:string,repeat:boolean) {
    const overlay=this.overlay;
    if(!overlay)return false;
    if(overlay.plaqueOpen){
      if(code==='KeyE'||code==='Escape'){
        if(!repeat)overlay.closePlaque();
        return true;
      }
      if(motion.has(code))overlay.closePlaque(); // Keep the same key event available to movement.
    }
    if(code!=='KeyE'||repeat)return false;
    const mark=this.available();
    if(!mark)return false;
    const p=LANDMARK_PLAQUES[mark.biome];
    this.archive.read(mark.biome);
    const d = this.session.dungeon;
    recordWitness(d, 'plaque', String(d.run.floor), mark.biome);
    this.readBiome=mark.biome;this.readUntil=performance.now()+7500;
    overlay.openPlaque(p.title,p.body);
    return true;
  }
}
