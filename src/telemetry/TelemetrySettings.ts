import type { TelemetryClient } from './TelemetryClient';

export function mountTelemetrySettings(client: TelemetryClient, host: HTMLElement) {
  const panel = document.createElement('details'), title = document.createElement('summary');
  title.textContent = '试玩统计与隐私设置';
  const text = document.createElement('p');
  text.textContent = '仅保存最近 256 条游戏事件。支持统计的部署会上报匿名选择、死亡和跑分；不含姓名或地图种子。';
  const label = document.createElement('label'), input = document.createElement('input');
  input.type = 'checkbox'; input.checked = client.enabled;
  label.append(input, ' 记录匿名试玩统计（关闭会清除本地记录）');
  input.addEventListener('change', () => client.setEnabled(input.checked));
  const btn = document.createElement('button');
  btn.type = 'button'; btn.textContent = '导出本地统计 JSON';
  btn.onclick = () => {
    const url = URL.createObjectURL(new Blob([client.exportJSON()], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = 'MiniNoita-local-stats.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const status = document.createElement('p');
  const sync = () => {
    status.textContent = !client.enabled ? '统计已关闭' :
      client.transport === 'connected' ? '已连接本站匿名接收端' : '本地记录 · 未连接接收端';
  };
  panel.addEventListener('toggle', sync); input.addEventListener('change', sync);
  panel.append(title, text, label, status, btn); host.append(panel); sync();
  return panel;
}
