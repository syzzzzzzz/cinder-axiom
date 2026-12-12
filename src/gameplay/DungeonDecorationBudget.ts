/** Limits full furnishings, not safety lighting. Coordinates are world pixels. */
export class DungeonDecorationBudget {
  private readonly placed = new Map<string, { x: number; y: number }[]>();
  allows(kind: string, x: number, y: number, limit: number, radius = 12 * 16) {
    const entries = this.placed.get(kind);
    return !entries || entries.length < limit &&
      !entries.some(p => (p.x - x) ** 2 + (p.y - y) ** 2 < radius ** 2);
  }
  add(kind: string, x: number, y: number) {
    let entries = this.placed.get(kind);
    if (!entries) {
      entries = [];
      this.placed.set(kind, entries);
    }
    entries.push({ x, y });
  }
  claim(kind: string, x: number, y: number, limit: number, radius?: number) {
    if (!this.allows(kind, x, y, limit, radius)) return false;
    this.add(kind, x, y);
    return true;
  }
}
