import { t } from '../i18n/messages';
import type { TelemetryClient } from './TelemetryClient';

export function mountTelemetrySettings(client: TelemetryClient, host: HTMLElement) {
  const panel = document.createElement('details'), title = document.createElement('summary');
  title.textContent = t('试玩统计与隐私设置');
  const text = document.createElement('p');
  text.textContent = t('默认关闭。开启后，本机保留最近 256 条事件，并向支持统计的本站发送匿名选择、死亡和跑分。') +
    t('不含姓名或地图种子。关闭后停止发送、清除本机记录，不能撤回已送达的数据。');
  const label = document.createElement('label'), input = document.createElement('input');
  input.type = 'checkbox'; input.checked = client.enabled;
  label.append(input, t(' 允许记录并发送匿名试玩统计'));
  input.addEventListener('change', () => client.setEnabled(input.checked));
  const btn = document.createElement('button');
  btn.type = 'button'; btn.textContent = t('导出本地统计 JSON');
  btn.onclick = () => {
    const url = URL.createObjectURL(new Blob([client.exportJSON()], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = 'Cinder-Axiom-local-stats.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const status = document.createElement('p');
  const sync = () => {
    input.checked = client.enabled;
    status.textContent = !client.enabled ? t('统计已关闭') :
      client.transport === 'checking' ? t('正在确认本站是否支持统计…') :
      client.transport === 'connected' ? t('已连接本站匿名接收端') : t('本地记录 · 未连接接收端');
  };
  client.subscribe(sync);
  panel.addEventListener('toggle', sync);
  panel.append(title, text, label, status, btn); host.append(panel); sync();
  return panel;
}
