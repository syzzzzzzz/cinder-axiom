import { DRAMA_HOLD_MS } from '../gameplay/bosses/BossDramaScript';
import { reducedMotion } from './MotionPreference';
import './boss-drama.css';

export class BossDramaOverlay {
  private readonly note = document.createElement('aside');
  private timer = 0;
  private until = 0;
  private hold = 0;

  constructor(private readonly host: HTMLElement) {
    this.note.id = 'bossDrama';
    this.note.setAttribute('role', 'status');
    this.note.hidden = true;
    host.append(this.note);
  }
  get frozen() { return performance.now() < this.hold; }
  get speaking() { return performance.now() < this.until; }
  clear() {
    clearTimeout(this.timer);
    this.note.hidden = true;
    this.hold = this.until = 0;
  }
  show(text: string, boss = true) {
    if (!boss && this.speaking) return;
    this.clear();
    const now = performance.now();
    const duration = boss ? 2500 : 2200;
    this.note.dataset.kind = boss ? 'boss' : 'clue';
    this.note.textContent = text;
    this.note.hidden = false;
    this.note.animate?.([{ opacity: 0 }, { opacity: 1, offset: .06 },
      { opacity: 1, offset: .84 }, { opacity: 0 }], { duration, fill: 'forwards' });
    this.timer = window.setTimeout(() => this.clear(), duration);
    if (!boss) return;
    this.until = now + duration;
    if (reducedMotion()) return;
    this.hold = now + DRAMA_HOLD_MS;
    for (const layer of this.host.querySelectorAll(':scope > canvas')) {
      layer.animate?.([{ translate: '-1px 0', scale: '1.016' },
        { translate: '1px 1px', scale: '1.01' }, { translate: '0 0', scale: '1' }],
      { duration: 260, easing: 'ease-out' });
    }
  }
}
