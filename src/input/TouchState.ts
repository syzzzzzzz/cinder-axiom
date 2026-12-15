export const DUNGEON_CAST_HOLD_MS = 180;
export const DUNGEON_CAST_DRAG_PX = 10;

export type Role = 'stick' | 'jump' | 'cast' | 'flask' | 'dash' | 'kick' | 'interact';
type Finger = { id: number; x: number; y: number };
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
export class TouchState {
  readonly fingers = new Map<Role, Finger>();
  private readonly roles = new Map<number, Role>();
  axis = 0;
  down = false;
  angle = 0;
  aimed = false;
  start(role: Role, id: number, x: number, y: number) {
    if (this.fingers.has(role) || this.role(id)) return false;
    this.fingers.set(role, { id, x, y });
    this.roles.set(id, role);
    if (role === 'cast') this.aimed = false;
    return true;
  }
  role(id: number) { return this.roles.get(id); }
  move(id: number, x: number, y: number, radius: number, dead: number, aimThreshold = 5) {
    const role = this.role(id);
    if (!role) return;
    const f = this.fingers.get(role)!;
    const dx = x - f.x, dy = y - f.y;
    if (role === 'stick') {
      const unit = dx / Math.max(radius, Math.hypot(dx, dy));
      this.axis = Math.sign(unit) * clamp((Math.abs(unit) - dead) / (1 - dead), 0, 1);
      this.down = dy > radius * .55 && dy > Math.abs(dx);
    }
    if (role === 'cast' && Math.hypot(dx, dy) >= aimThreshold) {
      this.angle = Math.atan2(dy, dx);
      this.aimed = true;
    }
  }
  end(id: number) {
    const role = this.role(id);
    if (role) this.fingers.delete(role);
    this.roles.delete(id);
    if (role === 'stick') { this.axis = 0; this.down = false; }
    if (role === 'cast') this.aimed = false;
  }
  clear() { this.fingers.clear(); this.roles.clear(); this.axis = 0; this.down = this.aimed = false; }
}
export function interaction(playing: boolean, plaque: boolean, exit: boolean, chest: number,
  contract: boolean, gear: boolean) {
  return playing && (plaque || exit || chest >= 0 || contract || gear);
}
export type ViewRect = { x: number; y: number; width: number; height: number };
export function pinchView(start: ViewRect, anchorX: number, anchorY: number, cx: number, cy: number,
  ratio: number, maxW: number, maxH: number): ViewRect {
  const zoom = clamp(Math.round(maxW / start.width * ratio * 12) / 12, 1, 4);
  const width = Math.round(maxW / zoom), height = Math.round(maxH / zoom);
  return { width, height, x: clamp(Math.round(anchorX - cx * width), 0, maxW - width),
    y: clamp(Math.round(anchorY - cy * height), 0, maxH - height) };
}
