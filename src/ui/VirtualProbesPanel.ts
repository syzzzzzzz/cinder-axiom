/** Static public instrument deck. Instrument state, geometry and transport samples live in LabProbes. */
export const panelMarkup = `
<header><strong>观测记录</strong><small>CH1–CH4 · 10 模拟秒</small></header>
<label class="probe-metric">示波器 <select id="probeChannel"></select></label>
<canvas id="probeScopeChart" width="320" height="116" aria-label="四通道时间曲线"></canvas>
<div id="probeRoster" aria-label="选择观测通道"></div>
<output id="probeCaption">尚无观测记录。</output>
<details id="probeDetails"><summary>全部测量字段</summary><dl id="probeValues"></dl></details>
<div class="probe-actions">
<button type="button" id="probeClear">清空记录</button>
<button type="button" id="probeRemove">移除所选</button>
<button type="button" id="probeCsv">导出 CSV</button><button type="button" id="probeJson">导出 JSON</button>
</div><p class="probe-foot">相对压强、照度、热与质量流率为引擎量，不是 SI 标定值。缺测记为 —。</p>`;

export const controlsMarkup = `
<label>科学仪器 <select id="probeShape">
<option value="point">点探针 CH</option><option value="line">截面通量线 L</option>
<option value="region">区域量热框 R</option></select></label>
<label><span class="probe-sr">仪器编号</span><select id="probeSlot"></select></label>
<button type="button" id="probeTool" aria-pressed="false">投放探针</button>
<button type="button" id="probePanelToggle" aria-expanded="false" aria-controls="probeScope">示波器 / 记录</button>
<span id="probeHelp" class="probe-help" aria-live="polite">点探针点击放置；通量线与量热框拖拽两端。</span>`;

export function deliverProbeFile(text:string,format:'json'|'csv',host:HTMLElement) {
  const file = 'MiniNoita-lab-probes.' + format;
  let url: string | undefined;
  try {
    if (typeof URL.createObjectURL !== 'function') throw Error('blob URLs unavailable');
    const a = document.createElement('a');
    if (!('download' in a)) throw Error('download unavailable');
    const mime = format === 'json' ? 'application/json' : 'text/csv;charset=utf-8';
    url = URL.createObjectURL(new Blob([text],{type:mime}));
    a.href=url; a.download=file; document.body.append(a);
    try { a.click(); } finally { a.remove(); }
    const frozen=url;
    window.setTimeout(()=>URL.revokeObjectURL(frozen),60000);
    return;
  } catch {
    if(url) URL.revokeObjectURL(url);
    // Never navigate away or include untrusted data in HTML; offline/nonsecure contexts can copy manually.
    host.querySelector('#probeExportFallback')?.remove();
    const wrap=document.createElement('div'), note=document.createElement('label');
    wrap.id='probeExportFallback';note.textContent='浏览器不支持下载，可复制完整 '+format.toUpperCase()+'：';
    const t=document.createElement('textarea'),close=document.createElement('button');
    t.readOnly=true;t.value=text;t.setAttribute('aria-label','导出数据');close.type='button';close.textContent='关闭';
    close.onclick=()=>wrap.remove();note.append(t);wrap.append(note,close);host.append(wrap);t.focus();t.select();
  }
}
