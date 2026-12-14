import type { GameSession } from '../game/GameSession';
import { dismissOnBackdrop } from '../ui/MobileDismiss';
import { qaContext, qaImage, qaSnapshot } from './QaCapture';
import { exportQa, packQa } from './QaExport';
import { addQa, clearQa, listQa, QA_TAGS, type QaRecord } from './QaStorage';
import './qa-recorder.css';

export function mountQaRecorder(session: GameSession, stopInput: () => void, readErrors: () => QaRecord['errors']) {
  const bug = document.createElement('button'), modal = document.createElement('dialog');
  bug.type = 'button';
  bug.id = 'qaBug';
  bug.textContent = 'BUG';
  bug.setAttribute('aria-label', 'BUG：记录试玩问题');
  modal.id = 'qaRecorder';
  modal.setAttribute('aria-labelledby', 'qaTitle');
  modal.innerHTML = `
    <section class="qa-panel">
      <header><h2 id="qaTitle">试玩问题记录</h2><button data-qa="close" aria-label="关闭">×</button></header>
      <nav><button data-qa="new">新记录</button><button data-qa="list">查看已记列表</button></nav>
      <form>
        <label>快捷标签<select required>${QA_TAGS.map(tag => '<option>' + tag + '</option>').join('')}</select></label>
        <label>备注<textarea maxlength="2000" rows="3" placeholder="刚才做了什么？发生了什么？"></textarea></label>
        <label class="qa-check"><input type="checkbox"> 附带 PHS3 快照（体积较大）</label>
        <button type="submit">保存到本机</button>
      </form>
      <div data-qa="history" hidden><ol></ol><div class="qa-actions">
        <button data-qa="export" disabled>一键打包导出</button><button data-qa="clear">清空</button>
      </div></div>
      <p role="status" aria-live="polite"></p>
      <small>记录只保存在这台设备，不自动上传。</small>
    </section>`;
  document.body.append(bug, modal);
  const get = <T extends HTMLElement>(name: string) => modal.querySelector<T>('[data-qa="' + name + '"]')!;
  const status = modal.querySelector('p')!, form = modal.querySelector('form')!;
  const tag = form.querySelector('select')!, note = form.querySelector('textarea')!;
  const includeSnapshot = form.querySelector('input')!, save = form.querySelector('button')!;
  const history = get('history'), list = history.querySelector('ol')!;
  const download = get<HTMLButtonElement>('export'), clear = get<HTMLButtonElement>('clear');
  let busy = false, confirmClear = false, viewEpoch = 0, exportFile: File | null = null;
  let startPaused = false, identity = session.sim, mode = session.mode;
  let at = '', context: unknown, errors: QaRecord['errors'] = [];
  let screenshot: Awaited<ReturnType<typeof qaImage>>;
  function message(text: string) { status.textContent = text; }
  function lock(on: boolean) {
    busy = on;
    save.disabled = on;
    get<HTMLButtonElement>('close').disabled = on;
    clear.disabled = on;
    get<HTMLButtonElement>('new').disabled = on;
    get<HTMLButtonElement>('list').disabled = on;
    download.disabled = on || !exportFile;
  }
  function editor() {
    viewEpoch++;
    form.hidden = false;
    history.hidden = true;
    message('');
  }
  async function reloadHistory(prefix = '') {
    const epoch = ++viewEpoch;
    exportFile = null;
    download.disabled = true;
    form.hidden = true;
    history.hidden = false;
    confirmClear = false;
    clear.textContent = '清空';
    list.replaceChildren();
    message(prefix || '正在读取本地记录…');
    try {
      const rows = await listQa();
      if (epoch !== viewEpoch || !modal.open) return;
      rows.slice().reverse().forEach(row => {
        const item = document.createElement('li');
        const extra = row.snapshot ? ' · PHS3' : row.snapshotError ? ' · 快照未生成' : '';
        item.textContent = new Date(row.at).toLocaleString() + ' · ' + row.tag + extra + ' · ' + row.note;
        list.append(item);
      });
      if (!rows.length) { message(prefix || '还没有记录。'); return; }
      message(prefix || '正在准备离线导出包…');
      const zip = await packQa(rows);
      if (epoch !== viewEpoch || !modal.open) return;
      const stamp = new Date().toISOString().slice(0, 19).replaceAll(':', '-');
      exportFile = new File([zip], 'cinder-axiom-qa-' + stamp + '.zip', { type: zip.type });
      download.disabled = busy;
      message(prefix || rows.length + ' 条记录，可离线导出。');
    } catch { if (epoch === viewEpoch) message('无法读取或打包本地记录。'); }
  }
  async function open() {
    if (session.qaOpen || session.benchmarkActive) return;
    startPaused = session.paused;
    identity = session.sim; mode = session.mode;
    session.qaOpen = true;
    stopInput();
    session.paused = true;
    at = new Date().toISOString();
    context = qaContext(session);
    errors = readErrors();
    screenshot = await qaImage();
    form.reset();
    editor();
    modal.showModal();
  }
  function close() { if (!busy) modal.close(); }
  modal.addEventListener('close', () => {
    if (modal.open) return;
    viewEpoch++;
    exportFile = null;
    session.qaOpen = false;
    stopInput();
    if (session.sim === identity && session.mode === mode && session.paused && !session.pausedByMenu) {
      session.paused = startPaused;
    }
  });
  modal.addEventListener('cancel', e => { e.preventDefault(); close(); });
  dismissOnBackdrop(modal, close);
  for (const kind of ['pointerdown', 'click'] as const) window.addEventListener(kind, e => {
    if (session.qaOpen && !modal.open) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  window.addEventListener('keydown', e => {
    if (!session.qaOpen) return;
    // Prevent global gameplay handlers from stealing keys while allowing native text entry and Tab.
    e.stopImmediatePropagation();
    if (e.key === 'Escape') { e.preventDefault(); close(); }
  }, true);
  window.addEventListener('mininoita:native-pause', e => {
    if (session.qaOpen) e.stopImmediatePropagation();
  }, true);
  get('close').onclick = close;
  get('new').onclick = editor;
  get('list').onclick = () => void reloadHistory();
  form.onsubmit = async e => {
    e.preventDefault();
    if (busy) return;
    lock(true);
    message('正在保存本地记录…');
    const row: QaRecord = {
      at, context, errors, ...screenshot, tag: QA_TAGS[tag.selectedIndex] ?? QA_TAGS[0], note: note.value.trim(),
    };
    if (includeSnapshot.checked) {
      try {
        if (identity !== session.sim || mode !== session.mode) throw Error('游戏场景已变化');
        Object.assign(row, await qaSnapshot(session));
      } catch (err) { row.snapshotError = err instanceof Error ? err.message : '快照生成失败'; }
    }
    try {
      await addQa(row);
      form.reset();
      void reloadHistory(row.snapshotError ? '记录已保存，但本次 PHS3 未生成。' : '已保存到本机。');
    } catch { message('无法保存。请先导出并清空旧记录，或检查设备存储空间。'); }
    finally { lock(false); }
  };
  download.onclick = async () => {
    if (busy || !exportFile) return;
    lock(true);
    try { await exportQa(exportFile); message('已打开导出操作，记录仍保留在本机。'); }
    catch { message('导出失败，记录未删除，可重试。'); }
    finally { lock(false); }
  };
  clear.onclick = async () => {
    if (!confirmClear) {
      confirmClear = true;
      clear.textContent = '确认清空';
      message('再次点击确认清空。此操作不会删除已导出的 ZIP。');
      return;
    }
    lock(true);
    try { await clearQa(); void reloadHistory('已清空本地记录。'); }
    catch { message('清空失败，记录未删除。'); }
    finally { lock(false); }
  };
  installDrag(bug, open);
}

function installDrag(button: HTMLButtonElement, open: () => Promise<void>) {
  let pointer = -1, sx = 0, sy = 0, ox = 0, oy = 0, moved = false;
  const position = (left: number, top: number) => {
    const room = button.getBoundingClientRect(), style = getComputedStyle(button);
    const edge = (side: string) => Number.parseFloat(style.getPropertyValue('--qa-' + side)) || 8;
    button.style.left = Math.max(edge('left'), Math.min(innerWidth - room.width - edge('right'), left)) + 'px';
    button.style.top = Math.max(edge('top'), Math.min(innerHeight - room.height - edge('bottom'), top)) + 'px';
    button.style.right = 'auto';
  };
  window.addEventListener('resize', () => {
    if (!button.style.left) return;
    const r = button.getBoundingClientRect();
    position(r.x, r.y);
  });
  button.onpointerdown = e => {
    if (pointer !== -1 || e.button !== 0) return;
    const r = button.getBoundingClientRect();
    pointer = e.pointerId; sx = e.clientX; sy = e.clientY; ox = r.x; oy = r.y; moved = false;
    button.setPointerCapture(pointer);
  };
  button.onpointermove = e => {
    if (pointer !== e.pointerId) return;
    const dx = e.clientX - sx, dy = e.clientY - sy;
    if (Math.hypot(dx, dy) > 6) moved = true;
    if (moved) position(ox + dx, oy + dy);
  };
  button.onpointerup = e => { if (pointer === e.pointerId) pointer = -1; };
  button.onpointercancel = e => { if (pointer === e.pointerId) { pointer = -1; moved = true; } };
  button.onclick = e => { if (!moved || e.detail === 0) void open(); };
}
