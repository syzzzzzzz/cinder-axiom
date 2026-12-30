/** Delays only an ambiguous kick. Movement, aim, jump and dash stay immediate. */
export const COMBAT_CHORD_MS = 100;
export type Strike = 'AirSlam' | 'DashKick' | 'KeyF';

export class CombatChord {
  private deadline: number | null = null;
  pressKick(now: number) {
    if (this.deadline === null && Number.isFinite(now)) this.deadline = now + COMBAT_CHORD_MS;
  }
  resolve(now: number, airborne: boolean, down: boolean, dashing: boolean): Strike | undefined {
    const until = this.deadline;
    if (until === null) return;
    // Air slam beats the sweep when an intentional down gesture is held in the air.
    const strike = now <= until && airborne && down ? 'AirSlam' : now <= until && dashing ? 'DashKick' :
      !airborne || now >= until ? 'KeyF' : undefined;
    if (strike) this.clear();
    return strike;
  }
  clear() { this.deadline = null; }
}
