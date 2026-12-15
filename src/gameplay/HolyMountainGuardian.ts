import * as M from '../core/materials';
import type { DungeonLab } from './DungeonLab';
import { announce } from './Expedition';
import { prize } from './events/EventRewards';
import { line } from '../i18n/Expedition';

/** Stored in the host graph so live, piercing shots retain their exact target across a reload. */
export class HolyMountainGuardian {
  readonly kind = 'holy_mountain_guardian';
  readonly width = 14;
  readonly height = 16;
  readonly magneticArmor = true;
  readonly combatant = true;
  wet = 0;
  hp = 148;
  shield = 1;
  age = 0;
  dead = false;
  paid = false;
  vx = 0;
  vy = 0;
  constructor(public x: number, public y: number) {}

  onFieldHeat(_x: number, _y: number, dose: number, kind: 'eddy' | 'joule') {
    if (kind === 'eddy' && dose > 0) this.shield = 0;
  }
  hurt(amount: number, _source: string, projectile?: string) {
    if (!Number.isFinite(amount) || amount <= 0 || this.dead) return;
    if (projectile === 'FLUX_PULSE' || projectile === 'CRYO_JET' || projectile === 'BRINE_ORB') this.shield = 0;
    this.hp = Math.max(0, this.hp - amount * (this.shield ? .09 : 1));
    this.dead = this.hp <= 0;
  }
  step(d: DungeonLab) {
    const p = d.wizard.player, w = d.sim.world;
    if (this.dead) {
      if (!this.paid) {
        this.paid = true;
        d.run.expedition.guardians++;
        d.run.gold += 85;
        prize(d, {x: Math.floor(this.x), y: Math.floor(this.y)}, 'rail');
        d.juice.impact('blast', this.x, this.y, 40);
        d.onAudioCue?.('bossDefeat', this.x, this.y);
        announce(d, line('守卫熄灭 · 高阶底架 +85 金', 'Sentinel down · frame +85g'));
      }
      return;
    }
    this.age++;
    const dx = p.x - 4 - this.x, dy = p.y - 2 - this.y;
    const dist = Math.max(1, Math.hypot(dx, dy));
    this.vx = .82 * this.vx + .26 * dx / dist;
    this.vy = .82 * this.vy + .25 * dy / dist + Math.sin(this.age / 11) * .04;
    this.x = Math.min(w.width - 32, Math.max(17, this.x + this.vx));
    this.y = Math.min(184, Math.max(39, this.y + this.vy));
    if (this.shield) {
      for (let y = this.y | 0; y <= this.y + 16; y++) for (let x = this.x | 0; x <= this.x + 14; x++) {
        const i = y * w.width + x;
        if (w.mat[i] === M.BRINE || w.mat[i] === M.CRYO_GEL || w.temp[i] < -25) this.shield = 0;
      }
    }
    if (dist < 19 && this.age % 48 === 0) {
      p.hurt(this.shield ? 15 : 8, line('圣山守卫构装体', 'Sanctum guardian'));
      d.onAudioCue?.('heavy', p.x, p.y);
    }
  }
  draw(c: CanvasRenderingContext2D) {
    if (this.dead) return;
    c.save();
    c.translate(this.x + 7, this.y + 8);
    c.fillStyle = '#372535';
    c.strokeStyle = this.shield ? '#86deff' : '#ff7649';
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(0,-9);
    c.lineTo(8,-4);
    c.lineTo(6,5);
    c.lineTo(0,10);
    c.lineTo(-6,5);
    c.lineTo(-8,-4);
    c.closePath();
    c.fill();
    c.stroke();
    c.fillStyle = '#ffe89f';
    c.fillRect(-2,-4,4,8);
    if (this.shield) for (const side of [-1,1]) {
      const a = this.age * .055 + side * Math.PI / 2;
      c.beginPath();
      c.arc(0,0,12,a,a+2.45);
      c.stroke();
    }
    c.restore();
  }
}
