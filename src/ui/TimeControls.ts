import type { GameSession } from '../game/GameSession';
import { TIME_SCALES } from '../game/TimeScale';
import './TimeControls.css';

export function showsTimeControls(session: GameSession) {
  return !session.isMenu() && !session.deathShown && (session.mode === 'SANDBOX' || session.debugBar);
}

/** The rate controller stays inside the existing playhead. No separate simulation or animation loop. */
export function bindTimeControls(session: GameSession, stepOnce: () => void, toggle: () => void) {
  const strip = document.createElement('span');
  strip.className = 'camera-clock';
  strip.setAttribute('role', 'group');
  strip.setAttribute('aria-label', '高速摄影机');
  const label = document.createElement('label');
  label.textContent = '倍率';
  label.htmlFor = 'timeScale';
  const rates = document.createElement('select');
  rates.id = 'timeScale';
  rates.title = '模拟时间倍率：[ 减慢，] 加速';
  for (const t of TIME_SCALES) rates.add(new Option((t === 1 ? '1.0' : String(t)) + '×', String(t)));
  const play = document.createElement('button');
  play.id = 'cameraPlay';
  play.type = 'button';
  play.title = '暂停或继续模拟，不打开菜单';
  play.onclick = () => { if (!session.benchmarkActive && !session.pausedByMenu) toggle(); };
  const step = document.createElement('button');
  step.type = 'button';
  step.id = 'stepFrame';
  step.textContent = '单帧 · .';
  step.title = '暂停后前进一个 1/60 秒模拟步（. 或 N）';
  strip.append(label, rates, play, step);
  document.querySelector('.playhead-tools')!.prepend(strip);
  rates.onchange = () => session.setTimeScale(Number(rates.value));
  step.onclick = stepOnce;
  session.onTimeStateChange = () => {
    rates.value = String(session.timeScale);
    play.textContent = session.paused ? '继续' : '暂停';
    strip.hidden = session.isMenu();
    step.disabled = !session.paused || session.pausedByMenu || session.benchmarkActive;
  };
  session.onTimeStateChange();
}
