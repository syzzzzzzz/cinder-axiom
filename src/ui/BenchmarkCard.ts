import type { BootTier, HardwareProfile } from '../perf/BootScores';
import type { StressReport } from '../perf/StressBenchmark';

export const tierNames: Record<BootTier, string> = {
  ULTRA: '极境满血', HIGH: '高精光影', BALANCED: '均衡画质', LOW: '轻量省电',
};

const diagnosis = { GPU: '图形光影受限', CPU: '物理算力受限', BALANCED: '算力均衡' };
const number = new Intl.NumberFormat('zh-CN');
const ms = (n: number | null | undefined) => n === null || n === undefined ? '—' : n.toFixed(2) + ' ms';

export function element<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', cls = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  if (cls) node.className = cls;
  return node;
}

function row(name: string, points: number, maximum: number, detail: string) {
  const node = element('div', '', 'bc-row');
  const title = element('span', name);
  const value = element('strong', number.format(points));
  const bar = element('progress');
  bar.max = maximum;
  bar.value = Math.min(points, maximum);
  bar.setAttribute('aria-label', name);
  bar.setAttribute('aria-valuetext', points + ' 分');
  node.append(title, value, bar, element('small', detail));
  return node;
}

export function makeCard(p: HardwareProfile, tier: BootTier = p.manualTier ?? p.tier) {
  const proxy = p.timingSource === 'raf-proxy';
  const card = element('section', '', 'bc-card');
  const head = element('header');
  const title = element('div');
  title.append(
    element('small', proxy ? '综合估分 · 帧间隔代理' : '综合总分 · 480×270 ULTRA 稳态 GPU 查询'),
    element('b', number.format(p.totalScore)),
  );
  head.append(title, element('strong', p.grade, 'bc-grade'));
  card.append(head, element('div', tier + '  ' + tierNames[tier] + (p.manualLocked ? ' · 手动锁定' : ''), 'bc-tier'));
  const gpuLabel = proxy
    ? 'rAF P75 ' + ms(p.renderProxyP75Ms)
    : '稳态 ' + ms(p.gpuSteadyMs ?? p.gpuP50Ms) + ' · P75 ' + ms(p.gpuP75Ms);
  const cpuLabel = '稳态 ' + ms(p.cpuSteadyMs ?? p.cpuP50Ms) + ' · P75 ' + ms(p.cpuP75Ms);
  card.append(row(proxy ? '光热渲染 · 代理估分' : '光热渲染 (GPU)', p.gpuScore, 3000, gpuLabel));
  card.append(row('物理演算 (CPU)', p.cpuScore, 3000, cpuLabel));
  const cadence = '评分 P90 / P50 · ' + ms(p.cadenceP90Ms) + ' / ' + ms(p.totalP50Ms);
  card.append(row('帧稳态', p.stabilityScore, 1000, cadence));
  card.append(element('p', diagnosis[p.bottleneck] + (p.isSoftwareRenderer ? ' · 软件渲染，推荐轻量档' : '')));
  const source = proxy
    ? '无有效 GPU 计时，以呈现帧间隔估分；不代表 GPU 毫秒或硬件认证。'
    : '全分辨率 ULTRA + 24 步 SSR 稳态 60 帧采样（截尾均值）。';
  card.append(element('small', source, 'bc-source'));
  return card;
}

export function makeStressCard(r: StressReport) {
  const card = element('section', '', 'bc-card');
  const head = element('header');
  const title = element('div');
  title.append(
    element('small', '20 秒四阶梯光热拷机 · 峰值像素吞吐'),
    element('b', r.peakThroughputMpx.toFixed(1) + ' Mpx/s'),
  );
  const status = r.contextLost ? 'LOST' : r.minFps >= 50 ? '丝滑' : r.minFps >= 30 ? '稳定' : '承压';
  head.append(title, element('strong', status, 'bc-grade'));
  card.append(
    head,
    element('div', `均帧 ${r.avgFps} FPS · 最低 ${r.minFps} FPS · 共提交 ${r.totalDraws} 次完整 RC/SSR 绘制`, 'bc-tier'),
  );
  for (const s of r.stages) {
    const detail = `${s.avgFps} FPS (低 ${s.lowFps}) · GPU ${ms(s.gpuSteadyMs)} · CPU ${ms(s.cpuSteadyMs)}`;
    card.append(row(s.label, Math.round(s.throughputMpx), Math.max(30, Math.ceil(r.peakThroughputMpx)), detail));
  }
  card.append(element('small', `适配器：${r.renderer}`, 'bc-source'));
  return card;
}

export function reportText(p: HardwareProfile) {
  const tier = p.manualTier ?? p.tier;
  return '[熔序 / Cinder Axiom 硬件标定] 总分 ' + p.totalScore + ' (' + p.grade + ') | 光热 ' + p.gpuScore
    + ' / 物理 ' + p.cpuScore + ' / 稳态 ' + p.stabilityScore + ' | 档位: ' + tier + ' | ' + diagnosis[p.bottleneck]
    + (p.timingSource === 'raf-proxy' ? ' | rAF 代理估分，非 GPU 实测' : ' | GPU 查询 (480x270 ULTRA)');
}

export function stressReportText(r: StressReport) {
  const stages = r.stages
    .map(s => `S${s.level}:${s.avgFps}FPS/${ms(s.gpuSteadyMs)}/${s.throughputMpx}Mpx/s`)
    .join(' | ');
  return `[熔序 / Cinder Axiom 20s 压力测试] 峰值 ${r.peakThroughputMpx} Mpx/s` +
    ` | 均 ${r.avgFps} FPS / 低 ${r.minFps} FPS | ${stages}`;
}

export async function copyReport(text: string, host: HTMLElement) {
  const status = element('small', '', 'bc-copy-status');
  host.querySelector('.bc-copy-status')?.remove();
  host.append(status);
  status.setAttribute('role', 'status');
  try {
    if (!window.isSecureContext || !navigator.clipboard) throw Error();
    await navigator.clipboard.writeText(text);
    status.textContent = '已复制';
  } catch {
    const field = element('textarea');
    field.readOnly = true;
    field.value = text;
    field.setAttribute('aria-label', '跑分战报文本');
    status.append(field);
    field.select();
    let copied = false;
    try { copied = document.execCommand('copy'); } catch { /* browser permits only manual copy */ }
    if (copied) status.textContent = '已复制';
    else status.append(' 长按或按 Ctrl+C / ⌘C 复制。');
  }
}
