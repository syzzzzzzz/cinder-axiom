/** Fixed per-kind observation slots, independent of any UI or audio consumer. */
export const materialChangeKinds = ['iceMelt', 'iceShatter', 'crystalShatter', 'woodBreak'] as const;
export type MaterialChangeKind = typeof materialChangeKinds[number];

export const materialChangePoints = () => ({
  iceMelt: { x: 0, y: 0 }, iceShatter: { x: 0, y: 0 },
  crystalShatter: { x: 0, y: 0 }, woodBreak: { x: 0, y: 0 },
});

export class MaterialChanges {
  readonly counts = { iceMelt: 0, iceShatter: 0, crystalShatter: 0, woodBreak: 0 };
  readonly points = materialChangePoints();

  readonly record = (kind: MaterialChangeKind, x: number, y: number) => {
    this.counts[kind]++;
    const point = this.points[kind];
    point.x = x;
    point.y = y;
  };
}
