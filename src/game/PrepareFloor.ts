import { nativeIndex, nativeSteps } from '../gameplay/biomes/AbyssNativeBiomes';
import { macroSteps } from '../gameplay/MacroTower';
import type { FloorStage } from '../gameplay/GrammarTower';
import type { GameSession } from './GameSession';
import { english } from '../i18n/locale';
import './prepare-floor.css';

const messages: Record<FloorStage, [string, string]> = {
  terrain: ['生成地形', 'Building terrain'],
  route: ['勘察通路', 'Surveying paths'],
  art: ['绘制洞窟', 'Painting cavern walls'],
  fixtures: ['布置机关', 'Placing mechanisms'],
  validation: ['检查出生点与出口', 'Checking landing and exit'],
  vault: ['安放密室', 'Placing the vault'],
  finish: ['准备入场', 'Preparing the descent'],
};

// A real task boundary lets the browser paint and handle input even on displays with throttled rAF.
function nextTask() {
  const scheduler = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
  if (scheduler?.yield) return scheduler.yield();
  return new Promise<void>(resolve => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => { channel.port1.close(); channel.port2.close(); resolve(); };
    channel.port2.postMessage(0);
  });
}

export async function prepareFloor(session: GameSession, next?: ReturnType<GameSession['dungeon']['run']['nextPlan']>) {
  const { run } = session.dungeon;
  const plan = next ?? { depth: run.floor, biomeId: run.biomeId, mutatorIds: run.mutatorIds };
  const token = Symbol();
  session.loading = token;
  const dialog = document.createElement('dialog'), status = document.createElement('strong');
  dialog.className = 'floor-loading';
  dialog.setAttribute('aria-label', english ? 'Descending' : '下潜中');
  dialog.oncancel = e => e.preventDefault();
  const title = document.createElement('small');
  title.textContent = (english ? 'Depth ' : '深度 ') + plan.depth + '  ·  ' + run.seed;
  status.setAttribute('role', 'status');
  dialog.append(title, status, document.createElement('progress'));
  document.body.append(dialog);
  try {
    dialog.showModal();
    const habitat = nativeIndex(run.seed,plan.depth);
    const steps = habitat >= 0 ? nativeSteps(session.sim,run.seed,plan.depth,habitat) :
      macroSteps(session.sim, run.seed, plan.depth, plan.biomeId, plan.mutatorIds);
    for (;;) {
      const result = steps.next();
      if (result.done) return result.value;
      status.textContent = messages[result.value][english ? 1 : 0];
      await nextTask();
      if (session.loading !== token) return;
    }
  } finally {
    dialog.close();
    dialog.remove();
    if (session.loading === token) session.loading = false;
  }
}
