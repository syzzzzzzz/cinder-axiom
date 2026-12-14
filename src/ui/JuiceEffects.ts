/** Presentation clock: impacts stop simulation ticks, never animation frames or audio. */
export type Notice =
  | 'BREACH KILL! +3x GOLD'
  | 'ENV KILL! +2x GOLD'
  | 'WET CRIT!'
  | 'BURNING!'
  | 'CORRODED!'
  | '炼金补给 +生命 / 法力'
  | import('../gameplay/PhysicalCriticals').Critical
  | 'NO MANA'
  | `已收容【${string}】 · ${string}`;
const inks: Partial<Record<Notice, string>> = {
  'BREACH KILL! +3x GOLD': '#ffcf31',
  'ENV KILL! +2x GOLD': '#ffe18c',
  'WET CRIT!': '#55cfff',
  'BURNING!': '#ff8947',
  'CORRODED!': '#a5e852',
  '炼金补给 +生命 / 法力': '#9ffed9',
  '爆燃暴击': '#f99b51',
  '感电暴击': '#74e9ff',
  '碎裂暴击': '#c4efff',
  '涡流过载': '#f6adff',
  'NO MANA': '#b5b0be',
};
export class JuiceEffects {
  private labels: { text: Notice; x: number; y: number; at: number }[] = [];
  private now = 0;
  private reportDelay = 1500;
  private deathAt: number | null = null;
  private pending = 0;
  private amp = 0;
  private px = 0;
  private py = 0;
  private phase = 0;
  hitStopped = false;
  shakeX = 0;
  shakeY = 0;
  reset() {
    this.labels = [];
    this.deathAt = null;
    this.hitStopped = false;
    this.pending = this.amp = this.shakeX = this.shakeY = this.phase = 0;
  }
  frame(now: number, px: number, py: number) {
    const dt = Math.max(0, now - this.now);
    this.now = now;
    this.px = px;
    this.py = py;
    this.hitStopped = this.pending > 0;
    if (this.pending) this.pending--;
    this.amp *= Math.exp(-dt / 105);
    this.phase += Math.min(dt, 50) * 0.093;
    this.shakeX = Math.round(Math.sin(this.phase + 1) * this.amp);
    this.shakeY = Math.round(Math.cos(1.37 * this.phase) * this.amp * 0.72);
  }
  impact(kind: 'blast' | 'crystal' | 'breach', x: number, y: number, strength: number) {
    const f = 1 / (1 + (Math.hypot(this.px - x, this.py - y) / 115) ** 2);
    this.amp = Math.min(9, this.amp + Math.min(8, strength * 0.19) * f);
    if (kind !== 'blast' || strength >= 18) {
      this.hitStopped = true;
      this.pending = Math.max(
        this.pending,
        Math.min(4, 2 + Math.floor(Math.max(0, strength - 18) / 12)),
      );
    }
  }
  notify(text: Notice, x: number, y: number) {
    if (
      this.labels.some(
        (l) =>
          l.text === text && this.now - l.at < 360 && Math.abs(l.x - x) < 13 && Math.abs(l.y - y) < 14,
      )
    )
      return;
    if (this.labels.length >= 64) this.labels.shift();
    this.labels.push({ text, x, y, at: this.now });
  }
  die(reportDelay = 1500) {
    if (this.deathAt !== null) return;
    this.reportDelay = reportDelay;
    this.deathAt = this.now;
  }
  get deathElapsedMs() {
    return this.deathAt === null ? 0 : this.now - this.deathAt;
  }
  get deathScale() {
    return this.deathAt === null ? 1 : this.deathElapsedMs < this.reportDelay ? 0.25 : 0;
  }
  get deathReportReady() {
    return this.deathAt !== null && this.deathElapsedMs >= this.reportDelay;
  }
  get deathZoom() {
    return this.deathAt === null ? 1 : 1 + 0.08 * Math.min(1, this.deathElapsedMs / 1050);
  }
  heartbeat(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, pulse: number) {
    c.save();
    c.strokeStyle = '#df193b';
    const beat = (0.45 + 0.55 * Math.cos((1 - pulse) * 3 * Math.PI) ** 2) * pulse;
    for (let i = 0; i < 7; i++) {
      c.globalAlpha = beat * (1 - i / 7);
      c.strokeRect(x + i + 0.5, y + i + 0.5, w - 2 * i - 1, h - 2 * i - 1);
    }
    c.restore();
  }
  draw(c: CanvasRenderingContext2D, ox: number, oy: number, w: number, h: number) {
    this.labels = this.labels.filter((v) => this.now - v.at < 1120);
    if (!this.labels.length) return;
    c.save();
    c.textAlign = 'center';
    c.textBaseline = 'bottom';
    for (const n of this.labels) {
      if (n.x < ox || n.x >= ox + w || n.y < oy || n.y >= oy + h) continue;
      const age = this.now - n.at;
      c.globalAlpha = Math.min(1, (1120 - age) / 220);
      c.font = 'bold ' + (n.text.startsWith('BREACH') ? 10 : 8) + 'px monospace';
      const pad = Math.ceil(c.measureText(n.text).width / 2) + 2,
        x = Math.round(Math.max(ox + pad, Math.min(ox + w - pad, n.x))),
        y = Math.round(Math.max(oy + 11, n.y - 4 - age * 0.012));
      c.fillStyle = '#211426';
      c.fillText(n.text, x - 1, y);
      c.fillText(n.text, x + 1, y + 1);
      c.fillStyle = inks[n.text] ?? '#8ae8cd';
      c.fillText(n.text, x, y);
    }
    c.restore();
  }
}
