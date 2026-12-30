import { line } from '../i18n/Expedition';

type Limit = '' | 'pressure' | 'stamina';
// Once lift sputters, avoid flashing the cue as trickle charge crosses one quantum every few ticks.
export function liftLimit(thrustInAir: boolean, stamina: number, pressure: number, prior: Limit): Limit {
  if (!thrustInAir) return '';
  if (stamina < (prior === 'stamina' ? 4 : 1)) return 'stamina';
  return pressure < (prior === 'pressure' ? 4 : 1) ? 'pressure' : '';
}
export class FlightFeedback {
  private limit: Limit = '';
  constructor(private readonly cue: HTMLElement) {}
  update(thrustInAir: boolean, stamina: number, pressure: number) {
    const limit = liftLimit(thrustInAir, stamina, pressure, this.limit);
    if (limit === this.limit) return;
    this.limit = limit;
    this.cue.hidden = !limit;
    this.cue.dataset.reason = limit;
    this.cue.textContent = limit === 'pressure' ? line('气压低 · 找上升气流', 'Low gas · seek updraft') :
      limit === 'stamina' ? line('耐力低 · 松手恢复', 'Tired · release jump') : '';
  }
}
