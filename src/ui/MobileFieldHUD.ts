import { hybridLabel } from '../gameplay/AbyssLayers';
import { t, term } from '../i18n/messages';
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
    this.gold.setAttribute('aria-label', t('金币'));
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
    const r = d.run, mountain = r.expedition.mountain?.active;
    const name = r.expedition.hybrid ? hybridLabel(r.expedition.hybrid) :
      term(d.boss || mountain || d.tower?.native ? d.layout.title : BIOMES[r.biomeId]?.name || d.layout.title);
    this.gold.hidden = r.state !== 'playing';
    this.tally.hidden = false;
    const gold = String(r.gold), tally = t('第 ') + r.floor + t(' 层 · ') + name + t(' · 击杀 ') + r.kills +
      t(' · 环境击杀 ') + r.envKills;
    if (this.gold.textContent !== gold) this.gold.textContent = gold;
    if (this.tally.textContent !== tally) this.tally.textContent = tally;
    const e = r.expedition;
    const mark = r.seed + '/' + r.floor + '/' + name + '/' + e.serial;
    if (mark === this.identity || r.state !== 'playing') return;
    this.identity = mark;
    this.depth.textContent = e.until > r.activeTicks ? e.notice : t('第 ') + r.floor + t(' 层 · ') + name;
    this.depth.hidden = true;
    requestAnimationFrame(() => {
      if (this.identity === mark && d.run.state === 'playing') this.depth.hidden = false;
    });
  }
}
