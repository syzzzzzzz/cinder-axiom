/** Reject weak gusts and let an existing bed ride out momentary drops in sampled airflow. */
export class WindGate {
  private quietAt = Infinity;

  reset() { this.quietAt = Infinity; }

  keep(time: number, level: number, active: boolean) {
    if (level > .020) this.reset();
    else if (this.quietAt === Infinity) this.quietAt = time;
    return active ? time - this.quietAt < .35 : level >= .055;
  }
}
