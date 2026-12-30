import { dismissOnBackdrop } from './MobileDismiss';
import { runBenchmark } from '../game/BenchmarkRunner';

type Profile = 'short' | 'full' | 'smoke';
type Report = Awaited<ReturnType<typeof runBenchmark>>;
type Start = (profile?: Profile) => Promise<Report>;
declare global {
  interface Window {
    __MININOITA_GPU_BENCHMARK__?: Start;
  }
}
function el<T extends HTMLElement>(id: string) {
  const node = document.getElementById(id);
  if (!node) throw Error('Missing benchmark control: ' + id);
  return node as T;
}

function summary(report: Report) {
  const { hardware: gpu, replay } = report;
  const hardware = gpu.hardwareAccelerated;
  const device = hardware === false ? '软件渲染，不是硬件认证' :
    hardware !== true ? '硬件身份未确认' : '已识别硬件渲染器';
  const cert = {
    'smoke-only': '冒烟检查，不作性能认证', 'not-verified-hardware': '没有可验证的硬件成绩',
    'incomplete': '未完成可比回放或完整压测',
    'insufficient-gpu-timing': '有效 GPU 光照计时不足（RC 和 Legacy 各需 10 帧）',
    'hardware': '固定步 GPU 回放已验证',
  }[report.certification as string] ?? '未验证';
  const timing = gpu.gpuTimingSupported ? '支持异步 GPU 查询' : '不支持 GPU 计时；CPU 时间不代表 GPU 耗时';
  const fmt = (v: number | null | undefined) => typeof v === 'number' ? v.toFixed(2) : '—';
  const leg = (label: string, row: typeof replay.rc) => [
    label + '：' + (row?.ticks ?? 0) + ' 步',
    '帧间隔 ' + fmt(row?.frameMs.p95),
    'CPU 提交 ' + fmt(row?.cpuSubmitMs.p95),
    'GPU ' + fmt(row?.gpu.gpuTotalMs.p95) + '（有效光照 ' + row.timedLightingFrames + ' 帧）',
    '输入→下一 rAF ' + fmt(row?.inputToPresentMs.p95),
  ].join(' · ');
  return [
    device + ' · ' + (gpu.unmaskedRenderer || '未公开渲染器名称'),
    cert + ' · ' + (report.durationMs / 1000).toFixed(1) + ' 秒',
    timing,
    'RC 与 Legacy：' + (replay.comparable ? '已完成可比回放' : '不满足完整配对条件，不作性能对比'),
    '以下为 P95 毫秒；— 表示无有效样本。',
    leg('RC', replay.rc), leg('Legacy', replay.legacy),
  ].join('\n');
}

function download(report: Report) {
  const data = JSON.stringify(report, null, 2) + '\n';
  const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
  const link = document.createElement('a');
  link.download = 'mininoita-gpu-' + report.profile + '-' + Date.now() + '.json';
  link.href = url;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function installHardwareBenchmark(setActive: (on: boolean) => void, onResult?: (r: Report) => void,
  canStart=()=>true) {
  const dialog = el<HTMLDialogElement>('gpuBenchDialog');
  const surface = el('gpuBenchSurface');
  const status = el('gpuBenchStatus');
  const result = el('gpuBenchSummary');
  const save = el<HTMLButtonElement>('gpuBenchDownload');
  const copy = el<HTMLButtonElement>('gpuBenchCopy');
  const close = el<HTMLButtonElement>('gpuBenchClose');
  const manual = el<HTMLTextAreaElement>('gpuBenchManual');
  let controller: AbortController | null = null;
  let report: Report | null = null;
  function dismiss() {
    if (controller) {
      controller.abort();
      status.textContent = '正在停止采样…';
    } else dialog.close();
  }
  close.onclick = dismiss;
  dismissOnBackdrop(dialog, dismiss);
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    dismiss();
  });
  dialog.addEventListener('keydown', (event) => event.stopPropagation());
  save.onclick = () => { if (report) download(report); };
  copy.onclick = async () => {
    const message = result.textContent || '';
    try {
      if (!window.isSecureContext || !navigator.clipboard) throw Error();
      await navigator.clipboard.writeText(message);
      status.textContent = '已复制摘要。';
    } catch {
      manual.value = message;
      manual.hidden = false;
      manual.focus();
      manual.select();
      let copied = false;
      try { copied = document.execCommand('copy'); } catch { /* manual selection remains */ }
      manual.hidden = copied;
      status.textContent = copied ? '已复制摘要。' : '摘要已选中，请按 Ctrl+C / ⌘C 复制。';
    }
  };
  const start = async (profile: Profile = 'short', fromButton = false) => {
    if (controller || !canStart()) throw Error('基准已在运行。');
    if (!['short', 'full', 'smoke'].includes(profile)) throw Error('未知采样档位。');
    if (!dialog.open) dialog.showModal();
    const abort = new AbortController();
    controller = abort;
    report = null;
    manual.hidden = save.hidden = copy.hidden = true;
    result.textContent = '';
    status.textContent = '准备独立 WebGL2 画布…';
    close.textContent = '取消';
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-label', '隔离基准回放');
    surface.replaceChildren(canvas);
    setActive(true);
    try {
      report = await runBenchmark({ profile, canvas, signal: abort.signal, onProgress: (message) => {
        status.textContent = message;
      } });
      save.hidden = copy.hidden = false;
      result.textContent = summary(report);
      status.textContent = report.completed ? '采样结束' : '部分采样，不能认证完整负载';
      if (fromButton) onResult?.(report);
      return report;
    } catch (error) {
      status.textContent = abort.signal.aborted ? '已取消。' : '未完成认证：' + String(error);
      throw error;
    } finally {
      controller = null;
      setActive(false);
      surface.replaceChildren();
      close.textContent = '关闭';
      if (abort.signal.aborted) dialog.close();
    }
  };
  window.__MININOITA_GPU_BENCHMARK__ = (profile) => start(profile);
  document.querySelectorAll('[data-gpu-benchmark]').forEach((button) => {
    button.addEventListener('click', () => { void start('short', true).catch(() => {}); });
  });
}
