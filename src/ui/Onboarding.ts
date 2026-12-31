import { t, term } from '../i18n/messages';
import { CASK_X, CASK_W, STEP_X } from '../gameplay/DungeonLesson';
import { dungeonFeedback } from '../gameplay/DungeonFeedback';
import { nearbyStation } from '../gameplay/DungeonRigging';
import { FirstDescent, GuidePreference, guideText, type GuideCue } from '../gameplay/FirstDescent';
import type { Rig } from '../gameplay/ModularWeapons';
import type { GameSession } from '../game/GameSession';
import type { RuntimeActions } from '../game/RuntimeActions';
import { reducedMotion } from './MotionPreference';
import { node, control } from './WandInspector';
import './onboarding.css';

function preferences() {
  try { return new GuidePreference(localStorage); }
  catch { return new GuidePreference(); }
}

type Actions = Pick<RuntimeActions, 'startRoguelike' | 'resumeGame' | 'stopInput'>;

/** HUD-level owner: the save format and core simulation know nothing about the prompt or DOM. */
export class Onboarding {
  private readonly store = preferences();
  private lesson?: FirstDescent;
  private band = node('aside');
  private marker = node('i');
  private caption = node('strong');
  private count = node('b');
  private replay = control(t('重玩新手引导'), () => this.restart());
  private confirm = false;
  private lastCue?: GuideCue;
  private lastTouch?: boolean;
  private lastKey = '';

  constructor(private session: GameSession, private actions: Actions, stage: HTMLElement) {
    const skip = control(t('跳过引导'), () => {
      this.actions.stopInput();
      this.lesson?.skip();
      this.stop();
    });
    skip.id = 'skip-onboarding';
    this.band.id = 'onboarding';
    this.marker.id = 'onboarding-target';
    this.marker.setAttribute('aria-hidden', 'true');
    this.caption.setAttribute('role', 'status');
    this.band.append(this.count, this.caption, skip);
    this.band.hidden = this.marker.hidden = true;
    stage.append(this.band, this.marker);
    this.replay.id = 'replay-onboarding';
    document.getElementById('hubRestart')?.after(this.replay);
  }

  private restart() {
    const s = this.session, d = s.dungeon, p = d.wizard.player, spawn = d.layout?.spawn;
    this.actions.stopInput();
    // Near an untouched lobby use the current world. Never discard an active run silently.
    if (s.isDungeon() && d.run.floor === 1 && !d.wizard.wands.casts && !d.run.isSandboxed &&
        d.tower?.encounters && !d.run.kills && Math.hypot(spawn.x - p.x, spawn.y - p.y) < STEP_X) {
      this.start(true);
      this.actions.resumeGame();
      return;
    }
    if (!this.confirm) {
      this.confirm = true;
      this.replay.textContent = t('结束本局并从首层重玩？再点确认');
      return;
    }
    void this.actions.startRoguelike(s.lastSeed, { starterKit: 'oil', large: true }).then(() => this.start(true));
  }

  start(replay = false) {
    this.stop();
    const d = this.session.dungeon;
    if (!replay && !this.store.firstRun || d.run.floor !== 1 || d.run.isSandboxed || !d.tower?.encounters) return;
    const g = this.lesson = new FirstDescent(this.store,
      d.wizard.wands.slots[0]?.rig?.FIELD_MOD === 'igniter' && d.wizard.wands.slots[0]?.rig?.COUPLER === 'direct',
      d.tower?.openingDirection??1);
    const { x, y } = d.layout.spawn;
    d.wizard.wands.onRigContact = (a, b, rig) => g.contact(g.direction===1?a-x:x+5-a,b-y,rig,d.wizard.wands.casts);
  }
  stop() {
    if (this.lesson) this.session.wizard.wands.onRigContact = undefined;
    this.lesson = undefined;
    this.hide();
  }
  private hide() {
    if (!this.band.hidden) this.band.hidden = true;
    if (!this.marker.hidden) this.marker.hidden = true;
    if (this.lastCue) delete document.body.dataset.guide;
    this.lastCue = undefined;
    const head = document.querySelector<HTMLElement>('#rigging-bench h2[data-lesson]');
    if (head) {
      head.textContent = t('炼金装配台');
      delete head.dataset.lesson;
    }
  }
  tick(jump: boolean, fired: boolean) {
    this.lesson?.tick(this.session.dungeon, jump, fired);
  }
  private atTerminal() {
    return nearbyStation(this.session.dungeon)?.name === '装配终端';
  }
  fit(frame: number, before: Rig, after: Rig) {
    if (this.lesson && this.atTerminal()) this.lesson.fit(frame, before, after);
  }
  trial(frame: number, rig: Rig) {
    if (!this.lesson || !this.atTerminal()) return;
    this.lesson.trial(frame, rig);
    if (this.lesson.finished) this.stop();
  }

  render() {
    const s = this.session, d = s.dungeon, g = this.lesson;
    if (this.confirm && !s.pausedByMenu) {
      this.confirm = false;
      this.replay.textContent = t('重玩新手引导');
    }
    if (!g) return;
    if (!s.isDungeon() || d.run.floor !== 1 || d.run.isSandboxed || d.run.state === 'dead') {
      this.stop();
      return;
    }
    const modal = document.querySelector('dialog[open]');
    const open = modal?.id === 'rigging-bench' && g.step === 4 &&
      this.atTerminal() && modal.matches('[data-page=shop]');
    if (s.pendingStarter || s.pausedByMenu || s.qaOpen || d.run.state !== 'playing' || (modal && !open)) {
      if (this.lastCue) this.hide();
      return;
    }
    const p = d.wizard.player, o = d.layout.spawn, v = s.viewport;
    const target = g.step === 1 ? STEP_X + 2 : g.step === 4 ? 15 : CASK_X + CASK_W / 2;
    const x=o.x+(g.step===4?target:g.direction===1?target:5-target)-v.x;
    const y=o.y-v.y-(g.step===4?7:2);
    const hazard = dungeonFeedback(d);
    // The lesson still observes actual input. A warning or offscreen practice area only hides the prompt.
    if (!open && (x < 0 || x > v.width || y < 0 || y > v.height || hazard?.hazard || hazard?.hurt)) {
      if (this.lastCue) this.hide();
      return;
    }
    const touch = document.body.classList.contains('touch-enabled');
    const cue = g.cue((p.x-o.x)*g.direction+3>STEP_X+2, g.step === 4 && this.atTerminal(), !!open);
    const useButton = d.chestNearby >= 0 || d.overExit || d.gear.nearby?.beacon;
    const key = cue === 'bench' ? useButton ? 'button' :
      document.querySelector<HTMLSelectElement>('[data-bind=interact]')?.selectedOptions[0]?.text : '';
    if (!open && (this.lastCue === 'fit' || this.lastCue === 'test')) this.hide();
    if (cue !== this.lastCue || touch !== this.lastTouch || key !== this.lastKey) {
      this.lastCue = cue;
      this.lastTouch = touch;
      this.lastKey = key ?? '';
      document.body.dataset.guide = cue;
      const line=term(guideText(cue,touch||key==='button',g.ignition,g.direction))
        .replace(' E ',' '+(key||'E')+' ');
      this.band.hidden = !!open;
      if (open && modal) {
        const head = modal.querySelector('h2')!;
        head.dataset.lesson = cue;
        head.textContent = cue === 'fit' ? t('4/4 · 换个零件') : t('4/4 · 点试射');
      } else {
        this.band.dataset.step = String(g.step);
        this.count.textContent = g.step + '/4';
        this.caption.textContent = line;
        if (!reducedMotion()) this.caption.animate([{ opacity: .25 }, { opacity: 1 }], 180);
      }
    }
    const hidden = !!open || cue === 'reload';
    if (this.marker.hidden !== hidden) this.marker.hidden = hidden;
    if (hidden) return;
    this.marker.style.left = (100 * x / v.width) + '%';
    this.marker.style.top = (100 * y / v.height) + '%';
  }
}
