/** Keep full RC on ULTRA/HIGH while moving; smaller profiles trade RC probe count rather than change lighting algorithm. */
export function shouldDowngradeMotionLight(tier: 'ULTRA' | 'HIGH' | 'BALANCED' | 'LOW' | null, moving: boolean) {
  return moving && tier !== 'ULTRA' && tier !== 'HIGH';
}
/** Full detail stills, lower-cost indirect lighting while a floor scrolls.
 * Hysteresis lets landing and small camera pauses settle before changing tier. */
export class LightBudget {
  private until = 0;
  private slow = 0;
  reset() {
    this.until = 0;
    this.slow = 0;
  }
  update(now: number, delta: number, active: boolean, moving: boolean) {
    if (!active) {
      this.reset();
      return false;
    }
    if (moving) this.until = Math.max(this.until, now + 180);
    if (delta > 24 && delta < 90) this.slow++;
    else this.slow = Math.max(0, this.slow - 1);
    if (this.slow >= 4) {
      this.slow = 0;
      this.until = Math.max(this.until, now + 750);
    }
    return now < this.until;
  }
}
