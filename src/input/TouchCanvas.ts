import { pinchView, type ViewRect } from './TouchState';
import type { GameSession } from '../game/GameSession';
type Pair = { x: number; y: number };
/** Leave native probe/brush listeners intact. A pending tap is painted on release, never under a two-finger pinch. */
export function mountCanvasGestures(canvas: HTMLCanvasElement, s: GameSession, active: () => boolean,
  resize: (w: number, h: number) => void) {
  const points = new Map<number, Pair>();
  let pending: PointerEvent | null = null, owned = -1, consumed = false, replaying = false;
  let anchorX = 0, anchorY = 0, distance = 1, initial: ViewRect = { ...s.viewport };
  function block(e: PointerEvent) { e.preventDefault(); e.stopImmediatePropagation(); }
  function pair() {
    const it = points.values(), a = it.next().value!, b = it.next().value!, r = canvas.getBoundingClientRect();
    return { cx: ((a.x + b.x) / 2 - r.left) / r.width, cy: ((a.y + b.y) / 2 - r.top) / r.height,
      d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) };
  }
  function replay(e: PointerEvent, type: string) {
    replaying = true;
    try {
      canvas.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerType: e.pointerType,
        pointerId: e.pointerId, clientX: e.clientX, clientY: e.clientY, buttons: 1, button: 0 }));
    } finally { replaying = false; }
  }
  function down(e: PointerEvent) {
    if (replaying || !active() || e.target !== canvas || e.pointerType !== 'touch') return;
    points.set(e.pointerId, { x: e.clientX, y: e.clientY });
    canvas.setPointerCapture(e.pointerId);
    if (points.size === 1) { pending = e; owned = e.pointerId; consumed = false; }
    else {
      if (!pending && !consumed && owned >= 0) {
        const q = new PointerEvent('pointercancel', { pointerId: owned, pointerType: 'touch' });
        replay(q, 'pointercancel');
      }
      consumed = true; pending = null;
      if (points.size === 2) {
        const p = pair();
        initial = { ...s.viewport }; distance = p.d;
        anchorX = initial.x + initial.width * p.cx; anchorY = initial.y + initial.height * p.cy;
      }
    }
    block(e);
  }
  function move(e: PointerEvent) {
    const finger = points.get(e.pointerId);
    if (replaying || !finger) return;
    finger.x = e.clientX; finger.y = e.clientY;
    if (consumed) {
      if (points.size === 2) {
        const p = pair(), world = s.sim.world;
        const v = pinchView(initial, anchorX, anchorY, p.cx, p.cy, p.d / distance, world.width, world.height);
        resize(v.width, v.height);
        s.viewport.x = s.menuCamera.x = v.x; s.viewport.y = s.menuCamera.y = v.y;
        s.overlayDirty = s.sim.changed = true;
      }
      block(e); return;
    }
    if (pending) {
      if (Math.hypot(e.clientX - pending.clientX, e.clientY - pending.clientY) < 3) { block(e); return; }
      const first = pending; pending = null; replay(first, 'pointerdown');
    }
  }
  function end(e: PointerEvent) {
    if (replaying || !points.has(e.pointerId)) return;
    if (pending && e.type === 'pointerup' && !consumed) replay(pending, 'pointerdown');
    points.delete(e.pointerId);
    pending = null;
    if (consumed) block(e);
    if (!points.size) { consumed = false; owned = -1; }
  }
  window.addEventListener('pointerdown', down, true);
  window.addEventListener('pointermove', move, true);
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) window.addEventListener(n, end, true);
  return () => { points.clear(); pending = null; consumed = false; owned = -1; };
}
