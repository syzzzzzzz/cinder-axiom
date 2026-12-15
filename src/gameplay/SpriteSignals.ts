import { isInteractive, type InteractiveEnemyKind } from './enemies/BiomeInteractiveEnemies';
import { reducedMotion } from '../ui/MotionPreference';
import type { Enemy } from './EnemyBody';
import type { EnemyKind } from './WorldGen';

const tau = Math.PI * 2;
const hp = new WeakMap<object, number>();
const secondFrame = new WeakSet<object>();

/** Presentation clock, not simulation: repeated draws of a stopped tick must consume the flash.
 * Keep this outside the save graph, with no temporary arrays or new state records per paint. */
export function hitWhite(actor: object, health: number, recent = false) {
  const previous = hp.get(actor);
  if (previous !== health) hp.set(actor, health);
  if (reducedMotion()) { secondFrame.delete(actor); return false; }
  if (previous === undefined ? recent : health < previous) {
    secondFrame.add(actor);
    return true;
  }
  return secondFrame.delete(actor);
}

// Windup lengths mirror the actual release clocks. A cooldown or broken line of sight clears charge in AI.
const durations: Record<Exclude<EnemyKind, InteractiveEnemyKind>, number> = {
  vacuum_arc_jelly: 84, rail_anchor_golem: 30, halite_crust_crab: 45,
  jet_siphon_worm: 90, molten_silica_form: 30, kiln_focus_eye: 110,
  ARC_DRONE: 42, GAS_STALKER: 36, ICE_CHARGER: 44, PRISM_TURRET: 48, CRYSTAL_SPIRIT: 33,
  MASON_GOLEM: 39, FROST_MOTH: 33, ACID_CARRIER: 36, MIST_DAMPENER: 36, OIL_SLIME: 32,
  FIRE_WISP: 36, STONE_TURRET: 48, POWDER_BEETLE: 42,
};
export function warningFraction(e: Enemy) {
  if (e.dead) return 0;
  if (e.kind === 'POWDER_BEETLE') return e.fuse > 0 && e.fuse <= 42 ? e.fuse / 42 : 0;
  if (e.charge <= 0 || e.timer > 0 || e.stains.stunTicks) return 0;
  const n = e.enrage && e.kind === 'STONE_TURRET' ? 30 : isInteractive(e.kind) ? 36 : durations[e.kind];
  return Math.min(1, Math.max(1, n - e.charge) / n);
}

export function warningRadius(r: number, fraction: number) {
  return r + Math.round(fraction * (r > 20 ? 24 : 9));
}

/** Broken reticle and outlined, font-independent exclamation point in world pixels. */
export function windup(c: CanvasRenderingContext2D, x: number, y: number,
  r: number, fraction: number, tick: number, offset = 0) {
  if (fraction <= 0) return;
  const big = r > 20, size = big ? 2 : 1;
  const radius = warningRadius(r, fraction), n = big ? 64 : 24;
  const top = y - r - 8 * size - offset;
  for (let j = 0; j < 2; j++) {
    const pad = 1 - j;
    c.fillStyle = !j ? '#23101f' : (reducedMotion() || (tick & 4)) ? '#ff693d' : '#fff893';
    for (let i = 0; i < n; i++) {
      if (i % (n / 4) >= n / 4 - 2) continue;
      const a = tau * i / n + tick * .043;
      c.fillRect(x + Math.round(Math.cos(a) * radius) - pad, y + Math.round(Math.sin(a) * radius) - pad,
        size + 2 * pad, size + 2 * pad);
    }
  }
  c.fillStyle = '#210e22';
  c.fillRect(x - size - 1, top - 1, size * 2 + 2, 7 * size + 2);
  c.fillStyle = '#fffcc2';
  c.fillRect(x - size, top, size * 2, 4 * size);
  c.fillRect(x - size, top + 5 * size, size * 2, 2 * size);
}

export function diamond(c: CanvasRenderingContext2D, x: number, y: number, r: number, h: number,
  shadow: string, light: string) {
  for (let i = 1 - h; i < h; i++) {
    const half = Math.floor(r * (1 - Math.abs(i) / h));
    c.fillStyle = shadow;
    c.fillRect(x, y + i, half + 1, 1);
    c.fillStyle = light;
    c.fillRect(x - half, y + i, half || 1, 1);
  }
}

export function orbit(c: CanvasRenderingContext2D, x: number, y: number, angle: number,
  radius: number, count: number, shadow: string, light: string, front: boolean) {
  const large = radius > 18;
  for (let i = 0; i < count; i++) {
    const a = angle + tau * i / count;
    if ((Math.sin(a) >= 0) !== front) continue;
    const px = x + Math.round(Math.cos(a) * radius);
    const py = y + Math.round(Math.sin(a) * radius * .38 + Math.cos(a) * radius * .19);
    diamond(c, px, py, large ? 2 : 1, large ? 5 : 2, shadow, light);
  }
}
