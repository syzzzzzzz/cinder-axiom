import { qaArchive } from './QaArchive';
import type { QaRecord } from './QaStorage';

export function packQa(records: readonly QaRecord[]) {
  const files: Array<{ name: string; blob: Blob }> = [];
  const reports = records.map(({ image, snapshot, ...metadata }, i) => {
    const base = 'bug-' + String(i + 1).padStart(3, '0');
    const screenshot = image ? base + '.jpg' : null;
    const checkpoint = snapshot ? base + '.phs3' : null;
    if (image && screenshot) files.push({ name: screenshot, blob: image });
    if (snapshot && checkpoint) files.push({ name: checkpoint, blob: snapshot });
    return { ...metadata, screenshot, checkpoint };
  });
  files.unshift({ name: 'reports.json', blob: new Blob([JSON.stringify({ schema: 1, reports }, null, 2)]) });
  return qaArchive(files);
}

function encode(chunk: Blob) {
  return new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',', 2)[1]);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(chunk);
  });
}

export async function exportQa(file: File) {
  const bridge = window.CinderQa;
  if (bridge) {
    if (!bridge.begin()) throw Error('导出窗口仍在使用中');
    try {
      const size = 48 * 1024;
      for (let i = 0; i < file.size; i += size) {
        if (!bridge.append(await encode(file.slice(i, i + size)))) throw Error('无法写入导出包');
      }
      if (!bridge.finish()) throw Error('无法打开系统文件选择器');
    } catch (err) { bridge.abort(); throw err; }
    return;
  }
  if (navigator.canShare?.({ files: [file] }) && navigator.share) {
    try { await navigator.share({ files: [file] }); return; }
    catch (err) { if (err instanceof DOMException && err.name === 'AbortError') return; }
  }
  const href = URL.createObjectURL(file), a = document.createElement('a');
  a.href = href; a.download = file.name; a.hidden = true;
  (document.getElementById('qaRecorder') ?? document.body).append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 30000);
}
