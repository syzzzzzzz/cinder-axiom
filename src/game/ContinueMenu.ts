import { dungeonSaveStore } from './DungeonSaveStore';

/** A read failure never clears the slot or silently starts a different run. */
export function bindContinueMenu(
  restore: (bytes: Uint8Array) => boolean | Promise<boolean>,
  isMenu: () => boolean,
  store = dungeonSaveStore,
) {
  const button = document.querySelector<HTMLButtonElement>('#hubContinue');
  const status = document.querySelector<HTMLElement>('#hubSaveStatus');
  const hub = document.querySelector<HTMLElement>('#modeHub');
  if (!button || !hub || !status) throw new Error('Missing dungeon save controls');
  let busy = false;
  let disposed = false;
  function refresh() {
    if (busy || disposed || !button || !status) return;
    const { status: state } = store;
    button.hidden = state !== 'ready' && state !== 'error' && state !== 'unavailable';
    button.textContent = state === 'ready' ? '继续探险' : '重试读档';
    status.textContent = state === 'unavailable' ? '此浏览器暂时无法使用本地存档。'
      : state === 'error' ? '本地存档读写失败，请检查存储空间。' : '';
    status.hidden = !status.textContent;
  }
  const unsubscribe = store.subscribe(refresh);
  refresh();
  void store.refresh();

  const resume = async () => {
    if (busy || disposed || !isMenu()) return;
    busy = button.disabled = hub.inert = true;
    status.hidden = false;
    status.textContent = '正在读取本机存档…';
    let rejected = false;
    try {
      const bytes = await store.load();
      if (bytes && !disposed && isMenu()) rejected = !await restore(bytes);
    } catch {
      rejected = true;
    } finally {
      busy = button.disabled = hub.inert = false;
      refresh();
      if (rejected && !disposed) {
        status.hidden = false;
        status.textContent = '无法恢复这份存档，可能已损坏或版本不兼容。原存档已保留。';
      }
    }
  };
  button.addEventListener('click', resume);
  return () => {
    disposed = true;
    unsubscribe();
    button.removeEventListener('click', resume);
  };
}
