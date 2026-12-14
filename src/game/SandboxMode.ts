import type { GameSession } from './GameSession';
import type { GameHud } from './GameHud';
import type { SceneView } from './SceneView';
import type { SceneEvents } from './SceneEvents';
import type { GameAudio } from './GameAudio';
import type { RuntimeActions } from './RuntimeActions';
import type { PublicState } from './GameTypes';
import { AIR, OIL, FIRE, SPARK, W, H } from '../core/materials';
import { AIRFLOW_LAB, THERMAL_LAB, fillFlowTracers } from '../core/FieldLabs';
import * as ui from '../ui/HUD';
import { getShowcase, resolveShowcase, pulseShowcase } from '../ui/Presets';
import { WIND_TUNNEL, seedWindTunnel, type TestSection } from '../ui/WindTunnelShowcase';
import { gameState } from './RuntimeSnapshot';
import { HYDROSTATIC_LAB } from '../physics/HydrostaticFixtures';
import { hydrostaticFor, setHydrostatic } from '../physics/HydrostaticPressure';
const hints = [
  '选择一个实验，或在画布上直接绘制。',
  '开始后水向下置换原油。等分层后点「点燃油层」。',
  '水落入岩浆，浅色蒸汽升到洞顶，遇冷重新滴水。',
  '运行会在左端导线打一个电火花。也可以用画笔自己触发。',
  '绿色酸液落下后逐渐消耗，产生上升气体。',
  '点火后留意沙堆、回弹碎屑和防护墙后的油池。',
  '先点燃火柴，或用「岩浆」画笔给洞穴添一盏灯。',
  'A/D 移动 · W 或空格喷气 · 左键施法 · 1–3 切换法杖',
];
/** Loads lab presets and binds their experiment controls; all brush and ignition locations are world pixels. */
export function createSandboxMode(
  session: GameSession,
  hud: GameHud,
  view: SceneView,
  audio: GameAudio,
  events: SceneEvents,
  actions: Pick<
    RuntimeActions,
    'transition' | 'showWorldState' | 'loadPuzzle' | 'beginRun' | 'toggle' | 'resetPuzzle' | 'tick'
  >,
) {
  function showPressureControl() {
    const enabled = !!hydrostaticFor(session.sim.world);
    hud.extra.textContent = enabled ? '关闭压力耦合' : '开启压力耦合';
    hud.extra.setAttribute('aria-pressed', String(enabled));
  }
  function showWindCouplingControl() {
    const enabled = session.sim.airflow.couplingEnabled;
    hud.extra.textContent = enabled ? '关闭风力耦合' : '开启风力耦合';
    hud.extra.setAttribute('aria-pressed', String(enabled));
  }
  function loadLab() {
    const p = Number(hud.preset.value);
    session.requestedIgnition = false;
    if (p === 9) {
      actions.loadPuzzle(session.lastPuzzle);
      return;
    }
    if (p === 8) {
      actions.beginRun(hud.dungeonHUD.readSeed());
      events.clearTotals();
      return;
    }
    loadPreset(p);
  }
  function loadPreset(id: string | number, options?: {
    retainProbes: boolean; prepare?: () => void; section?: TestSection;
  }): PublicState {
    const aliases: Record<string, number> = {
      FREE: 0,
      EMPTY: 0,
      WATER_OIL: 1,
      STEAM: 2,
      CIRCUIT: 3,
      ACID: 4,
      BLAST: 5,
      CAVE: 6,
      TRAINING: 7,
      THERMAL_WALL: THERMAL_LAB,
      AIRFLOW_BAFFLES: AIRFLOW_LAB,
    };
    const p =
      typeof id === 'number'
        ? id
        : (aliases[id.toUpperCase()] ?? resolveShowcase(id.toUpperCase()) ??
          (/^\d+$/.test(id) ? Number(id) : NaN));
    const fieldLab = p === THERMAL_LAB || p === AIRFLOW_LAB;
    const showcase = getShowcase(p);
    if (!Number.isInteger(p) || p < 0 || (p > 7 && !fieldLab && !showcase)) throw new RangeError('未知的沙盒预设。');
    actions.transition('SANDBOX');
    hud.preset.value = String(p);
    session.sandboxPreset = p;
    hud.dungeonHUD.visible(false);
    view.ambient.disabled = false;
    session.sim.resize(W, H);
    if (showcase) {
      session.showcaseId = p;
      if (p === WIND_TUNNEL) {
        const section = options?.section ?? 'cylinder';
        seedWindTunnel(session.sim.world, section);
        view.windBench.start(section, !!options?.section);
      } else showcase.seed(session.sim.world);
      if (p === HYDROSTATIC_LAB) setHydrostatic(session.sim.world, true);
      session.sim.dirty.curr.rect(0, 0, W - 1, H - 1);
    } else if (p !== 0) session.sim.lab(p);
    options?.prepare?.();
    session.training = p === 7;
    session.wizard.reset();
    ui.get('controlHelp').textContent = session.isWizard()
      ? 'A/D 移动 · W / 空格喷气 · P 切换画笔'
      : '拖动绘制 · 右键擦除 · 空格暂停 · . 单步';
    hud.wizardHUD.visible(session.isWizard());
    hud.wizardHUD.setRun(null);
    view.invalidateScene(options?.retainProbes);
    actions.showWorldState();
    ui.canvas.setAttribute(
      'aria-label',
      session.isWizard()
        ? '法杖试炼画布：移动、喷气、鼠标指向并施法'
        : '像素模拟画布：拖动画出所选材质',
    );
    hud.hint.textContent = hints[p] ?? '';
    hud.labRun.textContent =
      p === 7 ? '重开法杖试炼' : p === 6 ? '点燃火柴' : p === 5 ? '点火试爆' : '运行实验';
    if (p === THERMAL_LAB) {
      hud.hint.textContent = '按 F2 看热量穿过金属。右侧三格，从上到下是冰、水和火药。';
      hud.labRun.textContent = '启动／重做导热实验';
    }
    if (p === AIRFLOW_LAB) {
      hud.hint.textContent = '连按 F2 两次看风场。释放脉冲，观察烟团在挡板前后的走向。';
      hud.labRun.textContent = '释放气流脉冲';
    }
    if (showcase) {
      hud.hint.textContent = showcase.hint;
      hud.labRun.textContent = showcase.action;
    }
    if (fieldLab || showcase) {
      ui.get('controlHelp').textContent = 'F1 实时性能 · F2 切换科学透视 · 空格暂停或继续 · . 单步';
    }
    view.ambient.value = showcase ? String(showcase.ambient) : p === 7 ? '25' : p === 6 ? '7' : '46';
    view.lightingUI();
    hud.extra.hidden = p !== 1 && p !== HYDROSTATIC_LAB && p !== WIND_TUNNEL;
    if (p === HYDROSTATIC_LAB) showPressureControl();
    else if (p === WIND_TUNNEL) showWindCouplingControl();
    else {
      hud.extra.textContent = '点燃油层';
      hud.extra.removeAttribute('aria-pressed');
    }
    events.clearTotals();
    if (session.paused && !fieldLab && !showcase) actions.toggle();
    return gameState(session);
  }
  view.windBench.onSection = section => {
    const running = !session.paused;
    loadPreset(WIND_TUNNEL, { retainProbes: true, section });
    if (running && session.paused) actions.toggle();
  };
  hud.preset.onchange = () => {
    loadLab();
    if (
      !session.showcaseId && !session.isPuzzle() && !session.isDungeon() &&
      session.isWizard() === session.paused
    )
      actions.toggle();
  };
  hud.labRun.onclick = () => {
    if (session.isPuzzle()) {
      actions.resetPuzzle();
      return;
    }
    if (session.showcaseId) {
      if (session.showcaseId === 12 && session.sim.ticks !== 0) loadPreset(12);
      pulseShowcase(session.sim, session.showcaseId);
      if (session.paused) actions.toggle();
      return;
    }
    if (Number(hud.preset.value) === THERMAL_LAB) {
      if (session.sim.ticks !== 0) loadPreset(THERMAL_LAB);
      if (session.paused) actions.toggle();
      return;
    }
    if (Number(hud.preset.value) === AIRFLOW_LAB) {
      const sim = session.sim;
      fillFlowTracers(sim.world);
      sim.dirty.curr.rect(129, 111, 159, 164);
      sim.explodeFromSpell(99, 143, 10, 2);
      if (session.paused) actions.toggle();
      return;
    }
    if (Number(hud.preset.value) === 6) {
      session.sim.brush(158, 184, 1, FIRE);
      if (session.paused) actions.toggle();
      return;
    }
    loadLab();
    if (Number(hud.preset.value) === 3) session.sim.brush(100, 167, 2, SPARK);
    if (Number(hud.preset.value) === 5) session.sim.brush(219, 175, 1, FIRE);
    if (session.paused) actions.toggle();
  };
  function tryIgnition() {
    const p = session.sim.world.mat;
    for (let y = 1; y < H - 1; y++)
      for (let x = 90; x < 387; x++) {
        if (p[y * W + x] === OIL && p[(y - 1) * W + x] === AIR) {
          session.sim.brush(x, y - 1, 0, FIRE);
          session.requestedIgnition = false;
          hud.hint.textContent = '已点燃表层原油。水不会燃烧。';
          return;
        }
      }
  }
  hud.extra.onclick = () => {
    if (session.showcaseId === HYDROSTATIC_LAB) {
      const w = session.sim.world;
      setHydrostatic(w, !hydrostaticFor(w));
      showPressureControl();
      return;
    }
    if (session.showcaseId === WIND_TUNNEL) {
      const airflow = session.sim.airflow;
      airflow.couplingEnabled = !airflow.couplingEnabled;
      showWindCouplingControl();
      return;
    }
    session.requestedIgnition = true;
    hud.hint.textContent = '等原油浮到表面后自动点燃。';
    tryIgnition();
    if (session.paused) actions.toggle();
  };
  ui.pause.onclick = () => {
    if (!session.isMenu()) actions.toggle();
  };
  ui.step.onclick = () => {
    if (session.paused) {
      actions.tick();
      audio.flushAudio(performance.now(), true);
    }
  };
  ui.reset.onclick = loadLab;
  ui.clear.onclick = () => {
    if (session.mode !== 'SANDBOX') return;
    session.showcaseId = 0;
    setHydrostatic(session.sim.world, false);
    hud.extra.hidden = true;
    session.sim.clear();
    view.invalidateScene();
    session.wizard.stop();
    session.requestedIgnition = false;
    session.overlayDirty = true;
    view.invalidateGeometry();
    events.clearTotals();
  };
  ui.debug.onchange = () => {
    session.overlayDirty = true;
  };
  ui.radius.addEventListener('input', () => {
    session.overlayDirty = true;
  });
  ui.dispersion.addEventListener('input', () => {
    session.sim.dispersion = ui.dispersion.valueAsNumber;
    session.sim.dirty.curr.rect(0, 0, session.sim.world.width - 1, session.sim.world.height - 1);
    session.overlayDirty = true;
  });

  return { loadLab, loadPreset, tryIgnition };
}
export type SandboxMode = ReturnType<typeof createSandboxMode>;
