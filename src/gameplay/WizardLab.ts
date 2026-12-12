import { SimulationEngine } from '../core/SimulationEngine';
import { dummySpawn, wizardSpawn } from '../core/WizardPreset';
import { W, H } from '../core/materials';
import { LightField } from '../render/LightField';
import { Player } from './Player';
import { StainComponent } from './Stains';
import { Wands, type SpellTarget } from './Wands';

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

const witch = [
  '  111 ',
  ' 1111 ',
  ' 11111',
  ' 12221',
  ' 12231',
  '  2211',
  ' 1441 ',
  ' 14415',
  ' 14415',
  ' 11115',
  ' 11 1 ',
  ' 1  1 ',
];
const robe = ['#112738', '#5941a2', '#e7bc97', '#ffe5b2', '#8269d6', '#f1ac58'];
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
const dust = ['#ffd784', '#ffae67', '#9de5ff', '#87d697'];

export class WizardLab {
  readonly player = new Player();
  readonly wands = new Wands();
  readonly target = new PracticeTarget();
  readonly input = { left: false, right: false, thrust: false, touchAxis: 0, dive: false };
  casting = false;
  fireTap = false;
  aimX = 100;
  aimY = 180;
  paint = false;
  constructor() {
    this.wands.owner = this.player;
    this.reset();
  }
  reset() {
    this.player.staminaMax = 100;
    this.player.fireWard = this.player.insulated = false;
    this.player.reset(wizardSpawn.x, wizardSpawn.y);
    this.wands.reset();
    this.target.clear();
    this.stop();
    this.aimX = 100;
    this.aimY = 180;
    this.paint = false;
  }
  stop() {
    this.input.touchAxis = 0; this.input.dive = false;
    this.input.left = this.input.right = this.input.thrust = this.casting = this.fireTap = false;
  }
  step(sim: SimulationEngine, combat?: readonly SpellTarget[]) {
    if (!combat) this.target.step(sim);
    this.player.bloodPact = this.wands.rogue && this.wands.slots.some((w) => w.amplifier === 'BLOOD');
    this.player.step(sim, this.input);
    const p = this.player;
    this.wands.step(
      sim,
      p.x + p.width * 0.5,
      p.y + 5,
      this.aimX,
      this.aimY,
      !this.paint && !p.dead && !p.stains.stunTicks && (this.casting || this.fireTap),
      combat ?? (this.target.hp > 0 ? this.target : undefined),
    );
    this.fireTap = false;
  }
  light(field: LightField, showTarget = true) {
    const p = this.player;
    p.lantern(field);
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
    if (!p.dead && !p.flashing) {
      const x0 = Math.floor(p.x),
        y0 = Math.floor(p.y),
        right = this.aimX >= p.x + 3;
      for (let y = 0; y < witch.length; y++)
        for (let x = 0; x < 6; x++) {
          const v = witch[y][x];
          if (v === ' ') continue;
          c.fillStyle = robe[Number(v)];
          c.fillRect(x0 + (right ? x : 5 - x), y0 + y, 1, 1);
        }
      if (p.stains.burning > 0) {
        c.fillStyle = dust[frame % 2];
        c.fillRect(x0 + ((frame >> 1) % 5), y0 - 1, 1, 2);
      } else if (p.stains.wet > 20) {
        c.fillStyle = dust[2];
        c.fillRect(x0 + ((frame >> 3) % 5), y0 + 12, 1, 1);
      }
      if (this.input.thrust && p.stamina > 1) {
        c.fillStyle = dust[frame % 2];
        c.fillRect(x0 + 2 + (frame % 2), y0 + 11, 1, 2);
      }
    }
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
