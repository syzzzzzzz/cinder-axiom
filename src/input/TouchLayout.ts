const OLD_TOUCH_LAYOUT = 'mininoita_touch_layout_v1';
export const TOUCH_LAYOUT_KEY = 'mininoita_touch_layout_v2';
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
    scale: numeric(r.scale, 1, .8, 1.35), opacity: numeric(r.opacity, .30, .20, .80), positions,
  };
}
export class TouchLayoutStore {
  private current: TouchLayout;
  private listeners = new Set<() => void>();
  constructor(private readonly storage?: Pick<Storage, 'getItem' | 'setItem'>) {
    let saved: unknown;
    try {
      const current = storage?.getItem(TOUCH_LAYOUT_KEY);
      if (current) saved = JSON.parse(current);
      else {
        const prior = JSON.parse(storage?.getItem(OLD_TOUCH_LAYOUT) ?? 'null');
        if (prior && typeof prior === 'object') {
          saved = { ...prior, opacity: prior.opacity === .72 ? .30 : prior.opacity };
        }
      }
    } catch { /* private mode */ }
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

// The floating pad can be picked up outside the ring. Keep its artwork in the left rail
// (away from the map, vitals, centre of play and cartridge belt), not the captured finger.
export function inMoveZone(x: number, y: number, width: number, height: number) {
  return x >= 0 && x < width / 3 && y >= height * .40 && y < height;
}

export function landscapeStick(width: number, height: number, config: TouchLayout, point?: Position) {
  const p = config.positions.stick;
  const size = Math.min(72 * config.scale, width * .22, height * .32);
  const gap = size / 2 + 4;
  const x = point?.x ?? (p ? p.x * width / 100 : size / 2 + 16);
  const y = point?.y ?? (p ? p.y * height / 100 : height - size / 2 - 16);
  return {
    x: clamp(x, gap, Math.max(gap, width * .25 - gap)),
    y: clamp(y, Math.min(height - gap, height * .40 + gap), height - gap),
    size,
  };
}

// Normalized custom anchors share the same safe screen bounds as the editor. Defaults use thumb-sized offsets.
export function geometry(id: KeyId, width: number, height: number, config: TouchLayout) {
  const k = config.scale;
  const regular = (id === 'stick' ? 76 : id === 'cast' ? 64 :
    (id === 'jump' || id === 'dash') ? 52 : 44) * k;
  const gap = 6, unit = 44 * k + gap;
  // Keep the action grid at the lower right, the controller and belt at the lower left.
  const right = width - 32 * k - 9, inner = right - 54 * k - 7;
  const portrait = height > width;
  const bottom = height - 28 * k - 6, rise = portrait ? 54 * k + 7 : 58 * k + 6;
  const pitch = Math.min(unit, (inner - 33 * k - 9) / 5);
  const size = id.startsWith('wand') || id === 'flask' ? Math.min(40 * k, pitch - gap) : regular;
  const belt = (i: number): [number, number] => [8 + pitch * (i + .5), height - size / 2 - 5];
  const positions: Record<KeyId, [number, number]> = {
    stick: [38 * k + 8, height - 83 * k - (portrait ? 11 : 19)],
    cast: [right, bottom-rise], jump: [right, bottom], dash: [right, bottom-rise*2],
    interact: [inner, bottom], kick: [inner, bottom-rise], dive: [inner, bottom-rise*2],
    sandbox: [width - unit * 3.5, size / 2 + 4],
    inspect: [width - unit * 2.5, size / 2 + 4], codex: [width - unit * 1.5, size / 2 + 4],
    pause: [width - unit / 2, size / 2 + 4],
    erase: [inner, bottom], drawer: [right, bottom],
    wand1: belt(0), wand2: belt(1), wand3: belt(2), wand4: belt(3), flask: belt(4),
  };
  const p = config.positions[id];
  const maxY = height - size / 2 - (id === 'stick' ? Math.min(40 * k, pitch - gap) + 10 : 0);
  return {
    x: clamp(p ? p.x * width / 100 : positions[id][0], size / 2, width - size / 2),
    y: clamp(p ? p.y * height / 100 : positions[id][1], size / 2, maxY),
    size,
  };
}
