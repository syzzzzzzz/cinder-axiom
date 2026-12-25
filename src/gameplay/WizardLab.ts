import { playerPuppet, resetPuppet } from './PlayerPuppet';
import { drawPlayer } from './PlayerVisual';
import { SimulationEngine } from '../core/SimulationEngine';
import { dummySpawn, wizardSpawn } from '../core/WizardPreset';
import { W, H } from '../core/materials';
import { LightField } from '../render/LightField';
import { Player } from './Player';
import { StainComponent } from './Stains';
import { Wands, type SpellTarget, type WandSlot } from './Wands';
import { DIG_HOLD_MS, isMiningWand } from './WandSafety';

export class PracticeTarget {
  readonly x = dummySpawn.x;
  readonly y = dummySpawn.y;
  readonly width = dummySpawn.width;
  readonly height = dummySpawn.height;
  readonly stains = new StainComponent();
  get dead() {
    return this.hp <= 0;
  }
  hp = 100;
  lastHit = '';
  flash = 0;
  get wet() {
    return this.stains.wet;
  }
  clear() {
    this.hp = 100;
    this.flash = 0;
    this.lastHit = '';
    this.stains.reset();
  }
  hurt(amount: number, source: string) {
    if (this.hp <= 0) return;
    this.hp = Math.max(0, this.hp - amount);
    this.lastHit = source;
    this.flash = 14;
  }
  step(sim: SimulationEngine) {
    if (this.flash > 0) this.flash--;
    if (this.hp <= 0) return;
    this.stains.step(sim, this.x, this.y, this.width, this.height, false, false);
    if (this.stains.damage > 0) this.hurt(this.stains.damage, this.stains.damageSource);
  }
}

const dummy = [
  '  111  ',
  ' 11111 ',
  ' 13431 ',
  ' 14441 ',
  ' 11111 ',
  '  222  ',
  '  222  ',
  '  222  ',
  '  222  ',
  ' 22222 ',
  ' 22222 ',
];
const wood = ['#121923', '#ae6845', '#745540', '#6cc1d8', '#ffe98d', '#ffba6a'];


export class WizardLab {
  readonly player = new Player();
  readonly wands = new Wands();
  readonly target = new PracticeTarget();
  readonly input = { left: false, right: false, thrust: false, thrustTap: false, touchAxis: 0, dive: false };
  // Wall time at the input edge, never tick count (slow motion and catch-up must not bypass the hold).
  // Transient hand state stays outside wand simulation, save data and the physics event stream.
  private held?: WandSlot;
  private digReadyAt = 0;
  private sparkTicks = 0;
  get casting() {
    const slot = this.wands.slots[this.wands.selected];
    if (!this.held || this.held !== slot) return false;
    return isMiningWand(slot) ? this.digReadyAt > 0 && this.now() >= this.digReadyAt : this.digReadyAt === 0;
  }
  set casting(down: boolean) {
    if (!down) {
      this.held = undefined;
      this.digReadyAt = 0;
      return;
    }
    if (this.held) return;
    this.held = this.wands.slots[this.wands.selected];
    if (isMiningWand(this.held)) {
      this.fireTap = false;
      this.digReadyAt = this.now() + DIG_HOLD_MS;
      this.sparkTicks = 6;
    }
  }
  resetCast() {
    this.casting = this.fireTap = false;
    this.sparkTicks = 0;
  }
  fireTap = false;
  aimX = 100;
  aimY = 180;
  paint = false;
  private now() { return this.clock?.() ?? performance.now(); }
  constructor(private readonly clock?: () => number) {
    this.wands.owner = this.player;
    this.reset();
  }
  reset() {
    this.player.staminaMax = 100;
    this.player.fireWard = this.player.insulated = false;
    this.player.reset(wizardSpawn.x, wizardSpawn.y);
    resetPuppet(this.player);
    this.wands.reset();
    this.target.clear();
    this.stop();
    this.aimX = 100;
    this.aimY = 180;
    this.paint = false;
  }
  stop() {
    this.player.releaseThrust();
    this.input.touchAxis = 0; this.input.dive = this.input.thrustTap = false;
    this.input.left = this.input.right = this.input.thrust = false;
    this.resetCast();
  }
  step(sim: SimulationEngine, combat?: readonly SpellTarget[]) {
    if (!combat) this.target.step(sim);
    this.player.bloodPact = this.wands.rogue && this.wands.slots.some((w) => w.amplifier === 'BLOOD');
    this.player.step(sim, this.input);
    this.input.thrustTap = false;
    const p = this.player;
    const casts = this.wands.casts, slot = this.wands.slots[this.wands.selected];
    const fire = this.casting || (this.fireTap && !isMiningWand(slot));
    if (fire) this.sparkTicks = 0;
    else this.sparkTicks = Math.max(this.digReadyAt ? 2 : 0, this.sparkTicks - 1);
    this.wands.step(
      sim,
      p.x + p.width * 0.5,
      p.y + 5,
      this.aimX,
      this.aimY,
      !this.paint && !p.dead && !p.stains.stunTicks && fire,
      combat ?? (this.target.hp > 0 ? this.target : undefined),
      this.casting,
    );
    if (!combat) p.recoverFromTerrain(sim);
    const steering=!p.stunTicks&&Boolean(Number(this.input.right)-Number(this.input.left)||this.input.touchAxis);
    playerPuppet(p).step(sim,p,this.wands,this.aimX,this.aimY,this.wands.casts!==casts,steering,fire);
    this.fireTap = false;
  }
  light(field: LightField, showTarget = true, firstDescent = false) {
    const p = this.player;
    if (firstDescent && !p.dead) field.point(p.x + 3, p.y + 5, 255, 196, 116, 95);
    else p.lantern(field);
    const t = this.target;
    if (showTarget && t.hp > 0) field.emit(t.x + 3, t.y + 3, 37, 108, 150);
    this.wands.forEachGlow((x, y, r, g, b) => field.emit(x, y, r, g, b));
  }
  draw(
    c: CanvasRenderingContext2D,
    showingAim: boolean,
    frame: number,
    showTarget = true,
    clear = true,
  ) {
    if (clear) c.clearRect(0, 0, W, H);
    const p = this.player,
      t = this.target;
    if (showTarget && t.hp > 0) {
      for (let y = 0; y < dummy.length; y++)
        for (let x = 0; x < 7; x++) {
          const v = dummy[y][x];
          if (v === ' ') continue;
          c.fillStyle = t.flash > 0 && frame % 3 > 0 ? '#f6eafb' : wood[Number(v)];
          c.fillRect(t.x + x, t.y + y, 1, 1);
        }
      c.fillStyle = '#13182b';
      c.fillRect(t.x - 3, t.y - 4, 13, 2);
      c.fillStyle = t.wet > 15 ? '#74d9f4' : '#88c19a';
      c.fillRect(t.x - 3, t.y - 4, Math.round((t.hp * 13) / 100), 1);
    }
    drawPlayer(c,p,frame, this.sparkTicks > 0);
    this.wands.forEachGlow((x, y, r, g, b) => {
      c.fillStyle = 'rgb(' + r + ',' + g + ',' + b + ')';
      c.fillRect(x, y, 1, 1);
    });
    if (showingAim && !p.dead && !this.paint) {
      const x = this.aimX + 0.5,
        y = this.aimY + 0.5;
      c.strokeStyle = '#d8e4ffb0';
      c.lineWidth = 0.55;
      c.beginPath();
      c.moveTo(x - 5, y);
      c.lineTo(x - 2, y);
      c.moveTo(x + 2, y);
      c.lineTo(x + 5, y);
      c.moveTo(x, y - 5);
      c.lineTo(x, y - 2);
      c.moveTo(x, y + 2);
      c.lineTo(x, y + 5);
      c.stroke();
    }
  }
}
