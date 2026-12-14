import type { KeyBindings } from './KeyBindings';

const dead = .2;
function axis(value: number) {
  return Number.isFinite(value) ? Math.max(-1, Math.min(1, value)) : 0;
}
function scaled(value: number) { return Math.max(0, Math.min(1, (value - dead) / (1 - dead))); }
interface Wizard {
  aimX: number; aimY: number; casting: boolean; fireTap: boolean;
  player: { x: number; y: number; width: number; height: number };
  input: { thrust: boolean; touchAxis: number };
}
type Edge = 'pause' | 'interact' | 'roll' | 'kick' | 'slam' | 'prev' | 'next';
const edges: readonly [number, Edge][] = [
  [9, 'pause'], [3, 'interact'], [1, 'roll'], [2, 'kick'], [13, 'slam'], [4, 'prev'], [5, 'next'],
];
export class GamepadControls {
  private device = -1;
  private last = 0;
  private neutral = false;
  private lastAxis = 0;
  private fired = false;
  private releaseTrigger = false;
  constructor(
    private readonly bindings: KeyBindings,
    private readonly edge: (action: Edge) => void,
    private readonly blocked?: () => boolean,
  ) {}
  cancelCast() {
    this.fired = false;
    this.releaseTrigger = this.device >= 0;
    this.last &= ~128;
  }
  get thrust() { return Boolean(this.last & 1); }
  get casting() { return Boolean(this.last & 128); }
  clear(w: Wizard, pointer: boolean, index = this.device) {
    if (index !== this.device) return;
    if (this.lastAxis && w.input.touchAxis === this.lastAxis) w.input.touchAxis = 0;
    if (this.thrust) w.input.thrust = this.bindings.down('thrust');
    if (this.casting) w.casting = pointer || this.bindings.down('cast');
    if (this.fired) w.fireTap = pointer || this.bindings.down('cast');
    this.fired = false;
    this.last = this.lastAxis = 0;
    this.neutral = this.neutral || index >= 0;
    this.device = -1;
  }
  poll(w: Wizard, pointer: boolean, gameplay: boolean, paused: boolean) {
    let pad: Gamepad | null = null;
    try {
      const pads = navigator.getGamepads?.();
      if (pads) for (const candidate of pads) {
        if (candidate?.connected && candidate.mapping === 'standard') { pad = candidate; break; }
      }
    } catch { /* Gamepad access blocked by browser or iframe policy. */ }
    this.sample(w, pointer, gameplay, paused, pad);
  }
  sample(w: Wizard, pointer: boolean, gameplay: boolean, paused: boolean, pad: Gamepad | null) {
    if (this.device >= 0 && this.device !== pad?.index) this.clear(w, pointer);
    if (!pad) return;
    this.device = pad.index;
    let bits = 0;
    for (let i=0; i<16; i++) {
      const b = pad.buttons[i];
      if (b?.pressed || b?.value > .55) bits |= 1 << i;
    }
    // Disarm a held trigger without canceling unrelated movement or waiting for stick neutral.
    if (!(bits & 128)) this.releaseTrigger = false;
    else if (this.releaseTrigger || this.blocked?.()) {
      this.releaseTrigger = true;
      bits &= ~128;
    }
    const raw = axis(pad.axes[0]), dx = axis(pad.axes[2]), dy = axis(pad.axes[3]);
    const length = Math.hypot(dx,dy);
    const move = Number(Boolean(bits&32768)) - Number(Boolean(bits&16384)) || scaled(Math.abs(raw))*Math.sign(raw);
    if (this.neutral || (!gameplay && !paused)) {
      this.clear(w, pointer);
      this.neutral = !!bits || !!move || length > dead;
      return;
    }
    const pressed = bits & ~this.last;
    if (paused || (pressed & 512)) {
      this.clear(w, pointer);
      if (pressed & 512) this.edge('pause');
      else this.neutral = !!bits || !!move || length > dead;
      return;
    }
    if (this.lastAxis || move) w.input.touchAxis = move;
    this.lastAxis = move;
    if (length > dead) {
      const p = w.player;
      w.aimX = p.x + p.width/2 + dx*100/length;
      w.aimY = p.y + p.height/2 + dy*100/length;
    }
    if (this.thrust || (bits & 1)) w.input.thrust = !!(bits & 1) || this.bindings.down('thrust');
    if (this.casting || (bits & 128)) w.casting = pointer || !!(bits & 128) || this.bindings.down('cast');
    this.fired = Boolean(pressed & 128) || (this.fired && w.fireTap);
    if (this.fired) w.fireTap = true;
    this.last = bits;
    for (const [index, edge] of edges) if (pressed & (1 << index)) this.edge(edge);
  }
}
