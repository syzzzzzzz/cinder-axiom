import type { DungeonLab } from '../gameplay/DungeonLab';
import { BIOMES, type BiomeId } from '../gameplay/Biomes';
import './mobile-field-hud.css';

export class MobileFieldHUD {
  private readonly gold = document.createElement('span');
  private readonly depth = document.createElement('div');
  private readonly tally = document.createElement('p');
  private identity = '';

  constructor() {
    this.gold.id = 'mobileGold';
    this.gold.setAttribute('aria-label', '金币');
    this.gold.hidden = true;
    document.querySelector('#wizardHUD')!.append(this.gold);
    this.depth.id = 'mobileDepthCue';
    this.depth.setAttribute('role', 'status');
    this.depth.hidden = true;
    this.depth.addEventListener('animationend', () => { this.depth.hidden = true; });
    document.body.append(this.depth);
    this.tally.id = 'pauseFieldTally';
    this.tally.hidden = true;
    document.querySelector('#hubPauseTitle')!.after(this.tally);
  }

  hide() {
    this.depth.hidden = this.gold.hidden = this.tally.hidden = true;
    this.identity = '';
  }

  update(d: DungeonLab) {
    const r = d.run, name = d.boss ? d.layout.title : BIOMES[r.biomeId as BiomeId]?.name || d.layout.title;
    this.gold.hidden = r.state !== 'playing';
    this.tally.hidden = false;
    const gold = String(r.gold), tally = '第 ' + r.floor + ' 层 · ' + name + ' · 击杀 ' + r.kills +
      ' · 环境击杀 ' + r.envKills;
    if (this.gold.textContent !== gold) this.gold.textContent = gold;
    if (this.tally.textContent !== tally) this.tally.textContent = tally;
    const mark = r.seed + '/' + r.floor + '/' + name;
    if (mark === this.identity || r.state !== 'playing') return;
    this.identity = mark;
    this.depth.textContent = '第 ' + r.floor + ' 层 · ' + name;
    this.depth.hidden = true;
    requestAnimationFrame(() => {
      if (this.identity === mark && d.run.state === 'playing') this.depth.hidden = false;
    });
  }
}
