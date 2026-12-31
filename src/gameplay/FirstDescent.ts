import { BURNING, FIRE, OIL, WOOD } from '../core/materials';
import type { DungeonLab } from './DungeonLab';
import { CASK_W, CASK_X, STEP_X } from './DungeonLesson';
import { readyRig, SLOTS, type Rig, type PartId } from './ModularWeapons';

type Progress = 'done' | 'skipped';
export const GUIDE_KEY = 'cinder.onboarding.v1';
type StoragePort = Pick<Storage, 'getItem' | 'setItem'>;

export class GuidePreference {
  private status?: Progress;
  constructor(private store?: StoragePort) {
    try {
      const value = store?.getItem(GUIDE_KEY);
      if (value === 'done' || value === 'skipped') this.status = value;
    } catch { /* local storage may be disabled */ }
  }
  get firstRun() { return !this.status; }
  finish(result: Progress) {
    this.status = result;
    try { this.store?.setItem(GUIDE_KEY, result); } catch { /* keep the in-memory choice */ }
  }
}

type GuideStep = 1 | 2 | 3 | 4;
export type GuideCue = 'right' | 'left' | 'aim' | 'reload' | 'shoot' | 'return' | 'bench' | 'fit' | 'test';
const desktop = {
  right: '→ 移动，空格跳过台阶', left: '← 回跳越过台阶', aim: '左键射击，点燃油桶',
  reload: '按 R 快换弹仓', shoot: '朝前方左键试射', return: '回到标记处的终端',
  bench: '按 E 打开装配终端', fit: '点工具箱，换一个零件', test: '点试射，看反应',
};
const mobile = {
  ...desktop, right: '右推摇杆，轻点跳跃', left: '左推摇杆，跳回台阶', aim: '拖动施法，点燃油桶',
  reload: '点亮起的弹仓换弹', shoot: '轻点试射，拖动瞄准', bench: '点装配终端',
};
export const guideText = (cue: GuideCue, touch: boolean, ignition = true, direction=1) =>
  direction===-1&&cue==='right'?(touch?'左推摇杆，轻点跳跃':'← 移动，空格跳过台阶'):
    direction===-1&&cue==='left'?(touch?'右推摇杆，跳回台阶':'→ 回跳越过台阶'):
  cue === 'aim' && !ignition ? (touch ? '拖动施法，击中练习桶' : '左键射击，击中练习桶') :
    (touch ? mobile : desktop)[cue];

/**
 * Observer of committed simulation results. A click, failed cast, auto-step, interrupted reload
 * or preview request is not evidence. This is not part of the PHS3 simulation graph.
 */
export class FirstDescent {
  step: GuideStep = 1;
  finished?: Progress;
  private jumpFrom?: number;
  private chain = false;
  private impactAge = -1;
  private reload?: PartId;
  private oldPayload?: PartId;
  private loaded?: PartId;
  private released = false;
  private casts = 0;
  private mounted?: Rig;
  private editedFrame = -1;

  constructor(private preference: GuidePreference, readonly ignition = true, readonly direction=1) {}
  private finish(result: Progress) {
    this.finished = result;
    this.preference.finish(result);
  }
  skip() { if (!this.finished) this.finish('skipped'); }
  cue(pastStep: boolean, terminal: boolean, open: boolean): GuideCue {
    if (this.step === 1) return pastStep ? 'left' : 'right';
    if (this.step === 2) return 'aim';
    if (this.step === 3) return this.loaded ? 'shoot' : 'reload';
    if (open) return this.mounted ? 'test' : 'fit';
    return terminal ? 'bench' : 'return';
  }

  // Coordinates are relative to the spawn pose, which is the player's top left.
  movement(x: number, y: number, jumping: boolean, grounded: boolean) {
    if (this.step !== 1 || this.finished) return;
    const dx = x + 3 - (STEP_X + 2);
    if (grounded) this.jumpFrom = undefined;
    if (jumping && this.jumpFrom === undefined) this.jumpFrom = dx;
    if (this.jumpFrom === undefined || y > -2 || this.jumpFrom * dx > 0 ||
        Math.abs(this.jumpFrom - dx) < 2) return;
    this.step = this.chain && !this.ignition ? 3 : 2;
  }

  // Called by the real impact path after fuel and ignition have been applied, not at pointer down.
  contact(dx: number, dy: number, rig: Rig, casts = this.casts) {
    if (this.finished) return;
    if (this.step <= 2 && dx >= CASK_X - 4 && dx < CASK_X + CASK_W + 4 && dy >= 2 && dy <= 13) {
      if (!this.ignition) {
        this.chain = true;
        if (this.step === 2) { this.step = 3; return; }
      } else if (rig.FIELD_MOD === 'igniter') this.impactAge = 0;
    }
    // A point-blank shot can land before the end-of-step observer sees its cast.
    if (this.step === 3 && (this.released || casts > this.casts) &&
        this.loaded && rig.PAYLOAD === this.loaded) this.step = 4;
  }

  observeTarget(oil: number, wood: number, burning: number) {
    if (this.finished || this.step > 2) return;
    if (this.impactAge >= 0) {
      // A lit wood face alone does not qualify: wait for fire to spread to another cell.
      if (burning >= 2 && (wood || oil)) this.chain = true;
      if (++this.impactAge > 120) this.impactAge = -1;
    }
    // An eager player can light the barrel before the jump; don't require a second barrel.
    if (this.step === 2 && this.chain) this.step = 3;
  }

  cartridge(payload: PartId | undefined, target: PartId | undefined, fired: boolean) {
    if (this.finished || this.step !== 3) return;
    if (target) {
      this.oldPayload = payload;
      this.reload = target;
      this.released = false;
      this.loaded = undefined;
      return;
    }
    if (this.reload && this.reload === payload && payload !== this.oldPayload) this.loaded = payload;
    this.reload = undefined;
    if (payload !== this.loaded) this.loaded = undefined;
    if (fired && this.loaded) this.released = true;
  }

  fit(frame: number, before: Rig, after: Rig) {
    if (this.finished || this.step !== 4 || !SLOTS.some(k => after[k] !== before[k])) return;
    this.editedFrame = frame;
    this.mounted = readyRig(after) ? after : undefined;
  }
  trial(frame: number, rig: Rig) {
    if (!this.finished && this.step === 4 && this.mounted && frame === this.editedFrame &&
        SLOTS.every(k => rig[k] === this.mounted?.[k])) this.finish('done');
  }

  tick(d: DungeonLab, jump: boolean, fired: boolean) {
    if (this.finished || d.run.state !== 'playing' || d.run.floor !== 1) return;
    const { player: p, wands } = d.wizard, spawn = d.layout.spawn;
    this.casts = wands.casts;
    this.movement((p.x-spawn.x)*this.direction,p.y-spawn.y, jump && p.vy < -.2, p.grounded);
    if (this.step <= 2 && (this.impactAge >= 0 || this.chain)) {
      const w = d.sim.world;
      let oil = 0, wood = 0, burning = 0;
      for (let j = 0; j < 9; j++) for (let i = 0; i < CASK_W; i++) {
        const x=spawn.x+(this.direction===1?CASK_X+i:5-CASK_X-i);
        const k=(spawn.y+11-j)*w.width+x;
        const mat = w.mat[k];
        if (mat === FIRE || w.flags[k] & BURNING) {
          burning++;
          if (mat === OIL) oil++;
          if (mat === WOOD) wood++;
        }
      }
      this.observeTarget(oil, wood, burning);
    }
    this.cartridge(wands.slots[wands.selected]?.rig?.PAYLOAD, d.run.parts?.reload?.target, fired);
  }
}
