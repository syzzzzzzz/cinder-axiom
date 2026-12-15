import { t } from '../i18n/messages';
import { dungeonSaveStore } from './DungeonSaveStore';
import { restoreDungeonFrame } from './DungeonCheckpoint';

/** No Continue action until the committed slot is readable and passes the real cold decoder. */
export function bindContinueMenu(
  restore: (bytes: Uint8Array) => boolean | Promise<boolean>,
  isMenu: () => boolean,
  store = dungeonSaveStore,
  validate: (bytes: Uint8Array) => Promise<unknown> = restoreDungeonFrame,
) {
  const button = document.querySelector<HTMLButtonElement>('#hubContinue');
  const status = document.querySelector<HTMLElement>('#hubSaveStatus');
  const hub = document.querySelector<HTMLElement>('#modeHub');
  if (!button || !hub || !status) throw new Error('Missing dungeon save controls');
  let busy = false, checking = false, disposed = false;
  let verified: Uint8Array | undefined;
  function note(message = '') {
    status!.textContent = message;
    status!.hidden = !message;
  }
  const refresh = async () => {
    if (busy || checking || disposed) return;
    verified = undefined;
    button.hidden = true;
    if (!isMenu()) return;
    const { status: state } = store;
    note(state === 'unavailable' ? t('此浏览器暂时无法使用本地存档。')
      : state === 'error' ? t('本地存档读写失败。') : '');
    if (state !== 'ready') return;
    checking = true;
    status.dataset.saveState = 'checking';
    delete status.dataset.saveError;
    try {
      const bytes = await store.load();
      if (!bytes) { status.dataset.saveState = 'missing'; return; }
      await validate(bytes);
      if (disposed || !isMenu()) return;
      verified = bytes;
      button.hidden = false;
      status.dataset.saveState = 'ready';
    } catch (error) {
      status.dataset.saveState = 'invalid';
      status.dataset.saveError = error instanceof Error ? error.message : String(error);
      if (!disposed && isMenu()) note(t('存档不可恢复，原存档仍保留。'));
    } finally { checking = false; }
  };
  const unsubscribe = store.subscribe(() => { void refresh(); });
  const recheck = () => { void store.refresh(); };
  recheck();
  globalThis.window?.addEventListener('cinder:menu-entry', recheck);
  const resume = async () => {
    if (!verified || busy || disposed || !isMenu()) return;
    const bytes = verified;
    busy = button.disabled = hub.inert = true;
    note(t('正在读取本机存档…'));
    try {
      await Promise.resolve();
      if (disposed || !isMenu()) return;
      if (!await restore(bytes)) throw Error('Rejected checkpoint');
      note();
    } catch {
      verified = undefined;
      button.hidden = true;
      note(t('无法恢复这份存档，可能已损坏或版本不兼容。原存档已保留。'));
    } finally { busy = button.disabled = hub.inert = false; }
  };
  button.addEventListener('click', resume);
  return () => {
    disposed = true;
    unsubscribe();
    globalThis.window?.removeEventListener('cinder:menu-entry', recheck);
    button.removeEventListener('click', resume);
  };
}
