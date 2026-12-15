import { t } from '../i18n/messages';
import type { CalibrationLive } from '../perf/BootBenchmark';
import type { BootTier, HardwareProfile } from '../perf/BootScores';
import type { StressLive, StressReport } from '../perf/StressBenchmark';
import {
  copyReport, element, makeCard, makeStressCard, reportText, stressReportText, tierNames,
} from './BenchmarkCard';
import './benchmark-overlay.css';

interface Actions {
  rerun(): void;
  stress(): void;
  skip(): void;
  automatic(): void;
  manual(tier: BootTier): void;
  finished(): void;
}

function button(label: string, action: () => void) {
  const b = element('button', label);
  b.type = 'button';
  b.onclick = e => { e.stopPropagation(); action(); };
  return b;
}

const phaseLabels: Record<CalibrationLive['phase'], string> = {
  compile: '编译光追管线',
  warmup: '稳频预热',
  sample: '稳态采样',
  drain: '回收 GPU 计时',
};

export class BenchmarkOverlay {
  readonly canvas = element('canvas');
  private dialog = element('dialog', '', 'bc-dialog');
  private bar = element('progress');
  private telemetry = element('div', '', 'bc-live');
  private settingsPanels: HTMLDetailsElement[] = [];
  private state: 'idle' | 'running' | 'result' = 'idle';
  private timer = 0;
  private noticeText = '';
  private priorFocus: HTMLElement | null = null;

  constructor(private actions: Actions) {
    this.canvas.setAttribute('aria-label', '正在渲染的光热与物理微场景');
    this.dialog.setAttribute('aria-label', '地层观测仪');
    document.body.append(this.dialog);
    this.dialog.addEventListener('cancel', e => { e.preventDefault(); this.escape(); });
    this.dialog.addEventListener('click', () => { if (this.state === 'result') this.finish(); });
    for (const host of ['.hub-console', '#hubPauseLayer > div']) {
      const parent = document.querySelector(host);
      if (!parent) continue;
      const panel = element('details', '', 'bc-settings');
      const summary = element('summary', t('设置 / 硬件跑分'));
      panel.append(summary);
      parent.append(panel);
      this.settingsPanels.push(panel);
    }
    this.settings(null);
  }

  private keys = (e: KeyboardEvent) => {
    if (this.state === 'idle') return;
    e.stopImmediatePropagation();
    if (e.type !== 'keydown') return;
    if (e.key === 'Escape') { e.preventDefault(); this.escape(); }
    else if (e.key !== 'Tab' && e.key !== 'Enter' && e.key !== ' ') e.preventDefault();
  };

  private escape() {
    if (this.state === 'running') this.actions.skip();
    if (this.state === 'result') this.finish();
  }

  private open() {
    if (!this.dialog.open) {
      this.priorFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      this.dialog.showModal();
      window.addEventListener('keydown', this.keys, true);
      window.addEventListener('keyup', this.keys, true);
    }
  }

  begin(canvas = this.canvas, subtitle = '地层观测仪 · 正在标定光热与物理算力…') {
    window.clearTimeout(this.timer);
    this.state = 'running';
    this.notice('');
    const head = element('header', '', 'bc-heading');
    head.append(element('small', 'STRATA  /  CALIBRATION'), button('跳过', () => this.actions.skip()));
    const box = element('div', '', 'bc-preview');
    box.append(canvas);
    this.bar.max = 1;
    this.bar.value = 0;
    this.bar.setAttribute('aria-label', '标定进度');
    this.telemetry.textContent = '480×270 ULTRA · 准备中…';
    this.dialog.replaceChildren(head, element('h2', '地层观测仪'), box,
      element('p', subtitle), this.telemetry, this.bar);
    this.open();
  }

  progress(fraction: number, live?: CalibrationLive) {
    if (Number.isFinite(fraction)) this.bar.value = Math.min(1, Math.max(0, fraction));
    if (!live) return;
    const gpu = live.gpuMs !== null ? live.gpuMs.toFixed(2) + ' ms' : '—';
    const cpu = live.cpuMs !== null ? live.cpuMs.toFixed(2) + ' ms' : '—';
    const fps = live.fps > 0 ? live.fps + ' FPS' : '—';
    this.telemetry.textContent =
      `${phaseLabels[live.phase]} · ${fps} · GPU ${gpu} · CPU ${cpu} · 480×270 ULTRA`;
  }

  stressProgress(live: StressLive) {
    if (Number.isFinite(live.fraction)) this.bar.value = Math.min(1, Math.max(0, live.fraction));
    const gpu = live.gpuMs !== null ? live.gpuMs.toFixed(2) + ' ms' : '—';
    const cpu = live.cpuMs !== null ? live.cpuMs.toFixed(2) + ' ms' : '—';
    const fps = live.fps > 0 ? live.fps + ' FPS' : '—';
    this.telemetry.textContent =
      `[${live.stage}/${live.totalStages}] ${live.label} · ${fps} · GPU ${gpu} · CPU ${cpu}`;
  }

  result(p: HardwareProfile) {
    window.clearTimeout(this.timer);
    this.state = 'result';
    const footer = element('footer');
    const copy = button('复制跑分战报', () => {
      window.clearTimeout(this.timer);
      void copyReport(reportText(p), footer);
    });
    const stress = button('20 秒压力测试', () => {
      window.clearTimeout(this.timer);
      this.dismiss();
      this.actions.finished();
      this.actions.stress();
    });
    footer.append(copy, stress, button('进入游戏 →', () => this.finish()));
    this.dialog.replaceChildren(element('small', 'STRATA  /  硬件标定结果'), makeCard(p), footer);
    this.open();
    this.timer = window.setTimeout(() => this.finish(), 2600);
  }

  stressResult(r: StressReport) {
    window.clearTimeout(this.timer);
    this.state = 'result';
    const footer = element('footer');
    const copy = button('复制压测战报', () => { void copyReport(stressReportText(r), footer); });
    const rerun = button('再测一次', () => {
      this.dismiss();
      this.actions.finished();
      this.actions.stress();
    });
    footer.append(copy, rerun, button('返回', () => this.finish()));
    this.dialog.replaceChildren(element('small', 'STRATA  /  20 秒压力测试战报'), makeStressCard(r), footer);
    this.open();
  }

  private finish() {
    if (this.state !== 'result') return;
    this.dismiss();
    this.actions.finished();
  }

  dismiss() {
    window.clearTimeout(this.timer);
    this.state = 'idle';
    if (this.dialog.open) this.dialog.close();
    window.removeEventListener('keydown', this.keys, true);
    window.removeEventListener('keyup', this.keys, true);
    this.priorFocus?.focus({ preventScroll: true });
    this.priorFocus = null;
  }

  notice(text: string) {
    this.noticeText = text;
    for (const panel of this.settingsPanels) {
      const live = panel.querySelector('output');
      if (live) live.textContent = text;
    }
  }

  settings(p: HardwareProfile | null, manualTier: BootTier | null = null) {
    const lock = manualTier ?? (p?.manualLocked ? p.manualTier ?? p.tier : null);
    for (const panel of this.settingsPanels) {
      const body = element('div', '', 'bc-panel');
      body.append(p ? makeCard(p, lock ?? p.tier) : element('p', '尚无本机跑分。可重新标定，也可手动选档。'));
      const label = element('label', '画质档位 ');
      const select = element('select');
      select.append(new Option('自动推荐', 'auto'));
      for (const [tier, name] of Object.entries(tierNames)) select.append(new Option(tier + ' ' + name, tier));
      select.value = lock ?? 'auto';
      select.onchange = () =>
        select.value === 'auto' ? this.actions.automatic() : this.actions.manual(select.value as BootTier);
      label.append(select);
      const auto = button('恢复自动推荐', () => this.actions.automatic());
      auto.disabled = !lock;
      body.append(
        label, auto,
        button('重新标定跑分', () => this.actions.rerun()),
        button('20 秒压力测试', () => this.actions.stress()),
      );
      if (p) body.append(button('复制跑分战报', () => { void copyReport(reportText(p), body); }));
      const live = element('output', this.noticeText);
      live.setAttribute('role', 'status');
      body.append(live);
      panel.querySelector('.bc-panel')?.remove();
      panel.append(body);
    }
  }
}
