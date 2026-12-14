export const TOUCH_LAYOUT_KEY = 'mininoita_touch_layout_v1';
export const KEY_NAMES = {
  stick: '移动', cast: '施法', jump: '悬浮', interact: '互动', wand1: '杖一', wand2: '杖二',
  wand3: '杖三', wand4: '杖四', flask: '药瓶', dash: '翻滚', dive: '下砸', kick: '踢击', sandbox: '沙盒', erase: '橡皮',
  pause: '暂停', codex: '图鉴', inspect: '检视', drawer: '工具',
};
export type KeyId = keyof typeof KEY_NAMES;
export type Position = { x: number; y: number };
export interface TouchLayout {
  mode: 'auto' | 'on' | 'off';
  floating: boolean;
  assist: boolean;
  radius: number;
  deadzone: number;
  scale: number;
  opacity: number;
  positions: Partial<Record<KeyId, Position>>;
}
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
function numeric(n: unknown, fallback: number, low: number, high: number) {
  return typeof n === 'number' && Number.isFinite(n) ? clamp(n, low, high) : fallback;
}
export function parseTouchLayout(raw: unknown): TouchLayout {
  const r = raw && typeof raw === 'object' ? raw as Partial<TouchLayout> : {};
  const positions: TouchLayout['positions'] = {};
  for (const id of Object.keys(KEY_NAMES) as KeyId[]) {
    const p = r.positions?.[id];
    if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) {
      positions[id] = { x: clamp(p.x, 0, 100), y: clamp(p.y, 0, 100) };
    }
  }
  return {
    mode: r.mode === 'on' || r.mode === 'off' ? r.mode : 'auto',
    floating: r.floating !== false, assist: r.assist !== false,
    radius: numeric(r.radius, 43, 30, 64), deadzone: numeric(r.deadzone, .15, .05, .4),
    scale: numeric(r.scale, 1, .8, 1.35), opacity: numeric(r.opacity, .72, .25, .9), positions,
  };
}
export class TouchLayoutStore {
  private current: TouchLayout;
  private listeners = new Set<() => void>();
  constructor(private readonly storage?: Pick<Storage, 'getItem' | 'setItem'>) {
    let saved: unknown;
    try { saved = JSON.parse(storage?.getItem(TOUCH_LAYOUT_KEY) || 'null'); } catch { /* private mode */ }
    this.current = parseTouchLayout(saved);
  }
  get() { return this.current; }
  update(partial: Partial<TouchLayout>) { this.set(parseTouchLayout({ ...this.current, ...partial })); }
  reset() { this.set(parseTouchLayout(null)); }
  subscribe(fn: () => void) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  private set(value: TouchLayout) {
    this.current = value;
    try { this.storage?.setItem(TOUCH_LAYOUT_KEY, JSON.stringify(value)); } catch { /* quota or disabled */ }
    this.listeners.forEach(fn => fn());
  }
}
function storage() {
  try { return typeof window !== 'undefined' ? window.localStorage : undefined; } catch { return undefined; }
}
export const touchLayout = new TouchLayoutStore(storage());

// Normalized custom anchors share the same safe screen bounds as the editor. Defaults use thumb-sized offsets.
export function geometry(id: KeyId, width: number, height: number, config: TouchLayout) {
  const portrait = height > width;
  const regular = (id === 'stick' ? 76 : id === 'cast' ? 64 :
    (id === 'jump' || id === 'dash') ? 52 : 44) * config.scale;
  const gap = 5;
  const unit = 44 * config.scale + gap;
  // Reserve room for the jump button before laying out the four belt keys and the bottle.
  const strip = width - 52 * config.scale - 30;
  const pitch = Math.min(unit, strip / 5);
  const mx = clamp(width * (portrait ? .39 : .46), 6 + 2.5 * pitch, strip - 2.5 * pitch + 6);
  const size = id.startsWith('wand') || id === 'flask' ? pitch - gap : regular;
  const y0 = height - size / 2 - 7;
  const positions: Record<KeyId, [number, number]> = {
    stick: [size / 2 + 12, height - (portrait ? unit * 2.4 : unit * 1.6)],
    cast: [width - size / 2 - 12, height - unit * 2.0],
    kick: [width - unit * 3.12, height - unit * 1.68],
    dive: [width - unit * 3.12, height - unit * 2.83],
    sandbox: [width - unit * 3.5, size / 2 + 4],
    jump: [width - size / 2 - 18, height - unit * .66],
    interact: [width - unit * 2.05, height - unit * 1.5],
    dash: [width - unit * 1.8, height - unit * 3.3], erase: [width - unit * 1.8, y0],
    wand1: [mx - pitch * 2, y0], wand2: [mx - pitch, y0],
    wand3: [mx, y0], wand4: [mx + pitch, y0], flask: [mx + pitch * 2, y0],
    inspect: [width - unit * 2.5, size / 2 + 4], codex: [width - unit * 1.5, size / 2 + 4],
    pause: [width - unit / 2, size / 2 + 4], drawer: [width - size / 2 - 8, y0],
  };
  const p = config.positions[id];
  return {
    x: clamp(p ? p.x * width / 100 : positions[id][0], size / 2, width - size / 2),
    y: clamp(p ? p.y * height / 100 : positions[id][1], size / 2, height - size / 2),
    size,
  };
}
