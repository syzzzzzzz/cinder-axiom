import type { DungeonLab } from '../gameplay/DungeonLab';
import { wayfinderTarget } from '../gameplay/EncounterTrail';
import './wayfinder.css';

type Point = { x: number; y: number };
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Project the view-centre ray onto the safe frame; reserve both top corners for vitals and map.
 * Heading, unlike pin position, uses the hero even while the camera is clamped against a wall. */
function edge(width: number, height: number, q: Point) {
  const cx = width / 2, cy = height / 2;
  const dx = width * (q.x - .5), dy = height * (q.y - .5);
  const t = Math.min((cx-53) / Math.abs(dx), (cy-23) / Math.abs(dy));
  let x = cx + dx*t, y = cy + dy*t;
  if (y < 146 && (x < 240 || x > width-220)) {
    if (y < 28 && width >= 492) x = clamp(x, 240, width-220);
    else y = Math.min(cy, 146);
  }
  return { x: Math.round(x), y: Math.round(y) };
}

export class Wayfinder {
  private readonly box = document.createElement('div');
  private readonly arrow = document.createElement('i');
  private readonly label = document.createElement('span');
  private width = 0;
  private height = 0;

  constructor(stage: HTMLElement) {
    const el = this.box;
    el.id = 'wayfinder';
    el.hidden = true;
    el.setAttribute('aria-hidden', 'true');
    el.append(this.arrow, document.createElement('b'), this.label);
    stage.append(el);
    new ResizeObserver(([entry]) => {
      this.width = entry.contentRect.width;
      this.height = entry.contentRect.height;
    }).observe(stage);
  }

  hide() { this.box.hidden = true; }

  update(d: DungeonLab) {
    if (!d.tower || d.run.state !== 'playing' || d.wizard.player.dead) return this.hide();
    const el = this.box, p = d.wizard.player, cam = d.camera, target = wayfinderTarget(d);
    const dx = target.x - p.x - 3, dy = target.y - p.y - 6;
    const x = (target.x - cam.x) / cam.width, y = (target.y - cam.y) / cam.height;
    const onscreen = x >= 0 && x < 1 && y >= 0 && y < 1;
    const distance = String(Math.ceil(Math.hypot(dx, dy)));
    el.hidden = false;
    if (el.dataset.kind !== target.kind) el.dataset.kind = target.kind;
    if (el.dataset.onscreen !== String(onscreen)) el.dataset.onscreen = String(onscreen);
    if (el.dataset.x !== String(target.x)) el.dataset.x = String(target.x);
    if (el.dataset.y !== String(target.y)) el.dataset.y = String(target.y);
    if (el.dataset.distance !== distance) {
      el.dataset.distance = distance;
      this.label.textContent = distance + 'px';
    }
    if (onscreen || this.width < 120 || this.height < 60) return;
    const q = edge(this.width, this.height, { x, y });
    // Keep the route marker on the side rail, above the right thumb and below the minimap.
    if (document.querySelector('#touch-controls[data-compact=true][data-mode=play]')) {
      if (q.x < 150 || q.x > this.width - 170) q.y = clamp(q.y, 145, this.height - 186);
      else q.y = clamp(q.y, 60, this.height - 67);
    }
    el.style.left = q.x + 'px';
    el.style.top = q.y + 'px';
    this.arrow.style.transform = 'rotate(' + Math.atan2(dy, dx) + 'rad)';
  }
}
