import type { SpellTarget } from './WandCatalog';
export type Targets = SpellTarget | readonly SpellTarget[];
const contains = (t: SpellTarget, x: number, y: number) =>
  !t.dead && (t.containsPoint ? t.containsPoint(x,y) :
    x >= t.x && x < t.x + t.width && y >= t.y && y < t.y + t.height);
export function group(t?: Targets): readonly SpellTarget[] {
  return !t ? [] : 'hurt' in t ? [t] : t;
}
export function targetAt(t: Targets | undefined, x: number, y: number) {
  if (!t) return;
  if ('hurt' in t) return contains(t, x, y) ? t : undefined;
  for (const a of t) if (contains(a, x, y)) return a;
}
