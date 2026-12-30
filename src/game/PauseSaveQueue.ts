// Host-only scheduling: at most one writer, one trailing milestone/explicit pause. Explicit intent wins.
export type PauseSaveStatus = 'idle' | 'saving' | 'saved' | 'failed';
type Request<T> = { target: T; explicit: boolean };

export class PauseSaveQueue<T> {
  private active?: Request<T>;
  private trailing?: Request<T>;
  private latest?: Request<T>;

  constructor(
    private readonly current: (target: T) => boolean,
    private readonly write: (target: T) => Promise<boolean>,
    private readonly schedule: (job: () => void, explicit: boolean) => void,
    private readonly status: (value: PauseSaveStatus) => void,
  ) {}

  request(target: T | undefined, explicit: boolean, keepIfBusy = false) {
    if (target === undefined || !this.current(target)) {
      if (explicit) {
        this.latest = undefined;
        this.status('idle');
      }
      return;
    }
    // A one-shot gameplay milestone may queue behind a periodic save, never ahead of a user's pending pause.
    if (!explicit && this.active && (!keepIfBusy || this.trailing?.explicit)) return;
    const request = { target, explicit };
    if (explicit) {
      this.latest = request;
      this.status('saving');
    }
    if (this.active) this.trailing = request;
    else this.begin(request);
  }

  private begin(request: Request<T>) {
    this.active = request;
    this.schedule(() => void this.run(request), request.explicit);
  }

  private async run(request: Request<T>) {
    let saved = false;
    try {
      if (this.current(request.target)) saved = await this.write(request.target);
    } catch {
      // Rejected encoders and storage transactions must still release the next explicit intent.
    } finally {
      if (this.latest === request) {
        this.status(!this.current(request.target) ? 'idle' : saved ? 'saved' : 'failed');
        this.latest = undefined;
      }
      const next = this.trailing;
      this.trailing = this.active = undefined;
      if (next) this.begin(next);
    }
  }
}
