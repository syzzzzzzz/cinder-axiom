/**
 * Drawables submit world positions only. The host owns font rasterization and the projection:
 * never inherit the simulation canvas scale, CSS death zoom, camera rounding or resolution tier.
 */
type Kind = 'action' | 'warning' | 'trait' | 'notice' | 'critical' | 'damage';
type LabelSink = (text: string, x: number, y: number, kind: Kind, accent: string, alpha?: number) => void;
const writers = new WeakMap<CanvasRenderingContext2D, LabelSink>();

export function attachLettering(ctx: CanvasRenderingContext2D, put: LabelSink) {
  writers.set(ctx, put);
}

export function worldLabel(
  ctx: CanvasRenderingContext2D, text: string, x: number, y: number,
  kind: Kind, accent = '#edbc70', alpha = 1,
) {
  writers.get(ctx)?.(text, x, y, kind, accent, alpha);
}

type Box = { left: number; right: number; top: number; bottom: number };
type Point = { x: number; y: number };
type View = Point & { width: number; height: number };
type Glyph = Point & { el: HTMLElement; width: number; height: number };
const rails = '#mobileDepthCue,#mobileFieldHint,#wizardHUD,#tacticalMapDock,#dungeonBar,' +
  '#riggingDock,#riggingDock [role=status],#wayfinder,' +
  '#touch-controls [data-touch-id],#portalHint,#onboarding,#onboarding-target,#discoveryToast,#profilerHUD';
const priority: Record<Kind, number> = {
  warning: 5, action: 4, trait: 3, notice: 2, critical: 1, damage: 0,
};
const capacity: Record<Kind, number> = {
  warning: 24, action: 22, trait: 12, notice: 18, critical: 14, damage: 10,
};
const byPriority = (a: Glyph, b: Glyph) => priority[b.el.dataset.kind as Kind] - priority[a.el.dataset.kind as Kind];
const clamp = (v: number, low: number, high: number) => Math.max(low, Math.min(high, v));

/** Keep the preferred anchor, then try the next free row and finally the unobstructed middle lane. */
export function locateLabel(
  width: number, height: number, x: number, y: number, w: number, h: number, obstacles: Box[],
) {
  const first = height >= 275 ? 58 : 4, last = Math.floor(height - h - 4);
  if (w > width - 8 || last < first) return;
  const left = Math.round(clamp(x - w / 2, 4, Math.floor(width - w - 4)));
  const top = Math.round(clamp(y - h, first, last));
  let best = Infinity, chosen: Box | undefined;
  const consider = (l: number, t: number) => {
    const cost = Math.abs(l - left) + Math.abs(t - top);
    if (cost >= best || t < first || t > last) return;
    for (const b of obstacles) {
      if (l < b.right + 3 && l + w + 3 > b.left && t < b.bottom + 3 && t + h + 3 > b.top) return;
    }
    best = cost;
    chosen = { left: l, top: t, right: l + w, bottom: t + h };
  };
  // A valid free interval always starts at a boundary, so no per-pixel stepping across the stage.
  for (let lane = 0; lane < 4; lane++) {
    const l = lane === 0 ? left : lane === 1 ? Math.round((width - w) / 2) :
      lane === 2 ? 4 : Math.floor(width - w - 4);
    if (Math.abs(l - left) >= best) continue;
    consider(l, top);
    if (best === 0) break;
    for (const b of obstacles) {
      consider(l, Math.floor(b.top - h - 3));
      consider(l, Math.ceil(b.bottom + 3));
    }
  }
  return chosen;
}

export class WorldLettering {
  private readonly root = document.createElement('div');
  private readonly pool: Glyph[] = [];
  private readonly blocked: Box[] = [];
  private readonly shown: Glyph[] = [];
  private count = 0;
  private previous = 0;
  private rig?: HTMLElement;

  constructor(ctx: CanvasRenderingContext2D, private readonly view: View) {
    this.root.className = 'world-lettering';
    ctx.canvas.after(this.root);
    attachLettering(ctx, (text, x, y, kind, accent, alpha = 1) => {
      const v = this.view;
      if (x < v.x || y < v.y || x >= v.x + v.width || y >= v.y + v.height) return;
      // Bursts of chained kills may saturate the notice pool. Reserve capacity for hazards and controls.
      if (this.count >= capacity[kind]) return;
      if (this.count === this.pool.length) {
        const el = document.createElement('span');
        this.root.append(el);
        this.pool.push({ el, width: 0, height: 0, x, y });
      }
      const g = this.pool[this.count++];
      g.x = x; g.y = y;
      if (g.el.textContent !== text) g.el.textContent = text;
      if (g.el.dataset.kind !== kind) g.el.dataset.kind = kind;
      g.el.style.setProperty('--accent', accent);
      g.el.style.opacity = String(alpha);
      if (g.el.hidden) g.el.hidden = false;
    });
  }

  /** One measurement batch per frame with active labels; zero layout reads in an empty room. */
  flush(zoom: number, hero?: Point) {
    this.rig ??= document.getElementById('gearComparison') ?? undefined;
    const gear = hero && this.rig && !this.rig.hidden ? this.rig : undefined;
    for (let i = this.count; i < this.previous; i++) this.pool[i].el.hidden = true;
    this.previous = this.count;
    if (!this.count && !gear) return;
    this.shown.length = 0;
    this.blocked.length = 0;
    const v = this.view, frame = this.root.getBoundingClientRect(), { width, height } = frame;
    const px = (x: number) => width * (.5 + zoom * ((x - v.x) / v.width - .5));
    const py = (y: number) => height * (.5 + zoom * ((y - v.y) / v.height - .5));
    for (const el of document.querySelectorAll(rails)) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || el.getAttribute('data-onscreen') === 'true') continue;
      this.blocked.push({ left: r.left - frame.left, top: r.top - frame.top,
        right: r.right - frame.left, bottom: r.bottom - frame.top });
    }
    if (hero) this.blocked.push({ left: px(hero.x - 1), top: py(hero.y - 2),
      right: px(hero.x + 7), bottom: py(hero.y + 13) });
    for (let i = 0; i < this.count; i++) {
      const g = this.pool[i];
      const rect = g.el.getBoundingClientRect();
      g.width = Math.ceil(rect.width); g.height = Math.ceil(rect.height);
      this.shown.push(g);
    }
    this.count = 0;
    this.shown.sort(byPriority);
    if (gear) {
      const rect = gear.getBoundingClientRect();
      this.place({ el: gear, width: Math.ceil(rect.width), height: Math.ceil(rect.height),
        x: px(Number(gear.dataset.x)), y: py(Number(gear.dataset.y)) }, width, height);
    }
    for (const label of this.shown) {
      label.x = px(label.x); label.y = py(label.y);
      this.place(label, width, height);
    }
  }

  private place(g: Glyph, width: number, height: number) {
    const box = locateLabel(width, height, g.x, g.y, g.width, g.height, this.blocked);
    g.el.style.visibility = box ? '' : 'hidden';
    if (!box) return;
    this.blocked.push(box);
    g.el.style.left = box.left + 'px';
    g.el.style.top = box.top + 'px';
  }
}
