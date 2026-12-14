// A single budget for every category, floor, and mode. No queue: a muted entry is already in the book.
export const NOTICE_COOLDOWN_MS = 10_000;
export const NOTICE_LIFETIME_MS = 2_200;
const KEY = 'cinder_discovery_notice_v1';
type Store = Pick<Storage, 'getItem' | 'setItem'>;

function storage() {
  try { return globalThis.localStorage; } catch { return undefined; }
}

export class DiscoveryNotices {
  private last = -Infinity;
  private pending = false;

  constructor(private store: Store | undefined = storage()) {
    try {
      const value = JSON.parse(store?.getItem(KEY) ?? 'null');
      if (Number.isSafeInteger(value?.last)) this.last = value.last;
      this.pending = value?.unread === true;
    } catch { /* Private WebViews and older builds may have no valid notice state. */ }
  }

  get unread() { return this.pending; }

  offer(now: number, visible = true) {
    // A wall-clock rollback must not pop another banner. Start one clean cooldown at the new clock.
    if (Number.isSafeInteger(now) && now < this.last) this.last = now;
    const show = visible && Number.isSafeInteger(now) && now - this.last >= NOTICE_COOLDOWN_MS;
    if (show) this.last = now;
    else this.pending = true;
    this.save();
    return show;
  }

  acknowledge() {
    if (!this.pending) return;
    this.pending = false;
    this.save();
  }

  private save() {
    try { this.store?.setItem(KEY, JSON.stringify({ last: this.last, unread: this.pending })); }
    catch { /* In-memory cooldown and unread marker still work without persistent storage. */ }
  }
}
