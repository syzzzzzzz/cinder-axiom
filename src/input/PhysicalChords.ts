export const CHORD_WINDOW_MS = 100;
export type KeyRoute = (code: string, token: string, down: boolean) => void;

export class PhysicalChords {
  readonly held = new Set<string>();
  private readonly pressedAt = new Map<string, number>();
  private readonly pending = new Map<string, { code: string; route: KeyRoute; deadline: number }>();
  private readonly active = new Map<string, { code: string; token: string; route: KeyRoute; peer?: string }>();
  private readonly consumed = new Set<string>();

  constructor(
    private readonly single: (physical: string) => string,
    private readonly pair: (first: string, second: string) => string,
    private readonly mayPair: (physical: string) => boolean,
  ) {}

  press(physical: string, now: number, route: KeyRoute) {
    if (this.held.has(physical)) return;
    this.flush(now, true);
    this.held.add(physical);
    this.pressedAt.set(physical, now);
    if (this.mayPair(physical)) {
      for (const other of this.held) {
        if (other === physical || this.consumed.has(other) || this.active.has(other) ||
            now - (this.pressedAt.get(other) ?? -Infinity) > CHORD_WINDOW_MS) continue;
        const combined = this.pair(physical, other);
        if (!combined) continue;
        this.pending.delete(other);
        this.active.set(other, { code: combined, token: physical, route, peer: physical });
        this.active.set(physical, { code: combined, token: physical, route, peer: other });
        this.consumed.add(physical);
        this.consumed.add(other);
        route(combined, physical, true);
        return;
      }
      this.pending.set(physical, { code: this.single(physical), route, deadline: now + CHORD_WINDOW_MS });
      return;
    }
    this.beginSingle(physical, this.single(physical), route);
  }

  private beginSingle(physical: string, code: string, route: KeyRoute) {
    if (!code) return;
    this.active.set(physical, { code, token: physical, route });
    route(code, physical, true);
  }

  flush(now: number, beforePress = false) {
    for (const [physical, pending] of this.pending) {
      if (beforePress ? now <= pending.deadline : now < pending.deadline) continue;
      this.pending.delete(physical);
      this.beginSingle(physical, pending.code, pending.route);
    }
  }

  release(physical: string, allowTap = true) {
    if (!this.held.delete(physical)) return;
    this.pressedAt.delete(physical);
    this.consumed.delete(physical);
    const pending = this.pending.get(physical);
    this.pending.delete(physical);
    if (pending && allowTap) this.beginSingle(physical, pending.code, pending.route);
    const active = this.active.get(physical);
    this.active.delete(physical);
    if (!active) return;
    if (active.peer) this.active.delete(active.peer);
    active.route(active.code, active.token, false);
  }

  cancelPending() {
    for (const physical of this.pending.keys()) this.consumed.add(physical);
    this.pending.clear();
  }

  clear() {
    this.held.clear();
    this.pressedAt.clear();
    this.pending.clear();
    this.active.clear();
    this.consumed.clear();
  }
}
