import { drawContactHealth } from './BattleMarks';
import { nativeTones, nativeKind, drawNative } from './enemies/AbyssNativeEnemies';
import { worldLabel } from '../ui/WorldLettering';
import { isInteractive } from './enemies/BiomeInteractiveEnemies';
import { drawInteractive, pigments } from './enemies/InteractiveSprites';
import { eliteTraits, traitColors as halo } from './EliteTraits';
import type { Enemy } from './EnemyBody';
import type { EnemyKind } from './WorldGen';
import { diamond, hitWhite, orbit, warningFraction, windup } from './SpriteSignals';
import { reducedMotion } from '../ui/MotionPreference';

type Canvas = CanvasRenderingContext2D;
type Tones = readonly [string, string, string, string];
const white: Tones = ['#ffffff', '#ffffff', '#ffffff', '#ffffff'];
const tones: Record<EnemyKind, Tones> = {
  ...pigments, ...nativeTones,
  ARC_DRONE: ['#203a58', '#639fbd', '#79eaff', '#fffecb'],
  GAS_STALKER: ['#243226', '#49723e', '#9fc741', '#ffd85e'],
  ICE_CHARGER: ['#304661', '#67859e', '#b8e8ef', '#fcce80'],
  PRISM_TURRET: ['#382d5f', '#775ba3', '#bc99ff', '#dcffef'],
  CRYSTAL_SPIRIT: ['#292345', '#725ea1', '#a8beff', '#edffec'],
  MASON_GOLEM: ['#403c3b', '#986c58', '#ccb18a', '#ffb665'],
  FROST_MOTH: ['#394267', '#639bb8', '#97e5ef', '#f3eecb'],
  ACID_CARRIER: ['#323936', '#66804f', '#c5ee58', '#faad54'],
  MIST_DAMPENER: ['#275562', '#4c9cbb', '#9be9e1', '#ffecc4'],
  OIL_SLIME: ['#361d47', '#633f81', '#aa85d7', '#f4df88'],
  FIRE_WISP: ['#ba3045', '#ff8240', '#fff39c', '#ffeac9'],
  STONE_TURRET: ['#34334e', '#777d86', '#a9b2aa', '#ff6953'],
  POWDER_BEETLE: ['#241832', '#594355', '#d74f48', '#fff59d'],
};
const tau = Math.PI * 2;

function elite(c: Canvas, e: Enemy, t: number) {
  const id = e.trait ? eliteTraits.indexOf(e.trait) : 0;
  const second = e.secondaryTrait ? eliteTraits.indexOf(e.secondaryTrait) : -1;
  const r = Math.ceil(e.width / 2) + 2;
  c.fillStyle = halo[id];
  for (let j = 0; j < 20; j++) {
    if (j === 10 && second >= 0) c.fillStyle = halo[second];
    const a = j * tau / 20 + t * .04;
    c.fillRect(Math.round(Math.cos(a) * r), Math.round(Math.sin(a) * (e.height / 2 + 2)), j % 5 ? 1 : 2, 1);
  }
  glyph(c, id, -r - 5);
  if (second >= 0) glyph(c, second, r + 1);
}

function glyph(c: Canvas, id: number, x: number) {
  c.fillStyle = '#171226'; c.fillRect(x - 1, -4, 7, 9);
  c.fillStyle = halo[id];
  if (id === 0) {
    c.fillRect(x, -2, 5, 4); c.fillRect(x + 1, 2, 3, 1);
    c.fillStyle = '#171226'; c.fillRect(x + 2, -2, 1, 3);
  } else if (id === 1) {
    c.fillRect(x, -1, 1, 4); c.fillRect(x + 2, -3, 1, 6); c.fillRect(x + 3, 0, 2, 3); c.fillRect(x, 2, 5, 1);
  } else if (id === 2) {
    for (let j = 0; j < 7; j++) c.fillRect(x + 3 - (j % 4), j - 3, 2, 1);
    c.fillRect(x + 1, 0, 3, 1);
  } else if (id === 3) {
    diamond(c, x + 2, 1, 2, 3, halo[id], '#fffcdc'); c.fillRect(x + 2, -3, 1, 2);
  } else if (id === 4) {
    c.fillRect(x, -2, 5, 3); c.fillRect(x + 1, 1, 1, 3); c.fillRect(x + 4, 1, 1, 2);
  } else {
    for (let j = 0; j < 5; j++) {
      c.fillRect(x + j, j - 2, 1, 1); c.fillRect(x + j, 2 - j, 1, 1);
    }
    c.fillRect(x + 2, -3, 1, 7);
  }
}

function flyers(c: Canvas, e: Enemy, p: Tones, t: number, b: number) {
  const y = b - 1;
  if (e.kind === 'CRYSTAL_SPIRIT') {
    orbit(c, 0, y, t * .09, 6, 4, p[1], p[2], false);
    diamond(c, 0, y, 4, 5, p[0], p[1]);
    diamond(c, 0, y, 2, 4, p[1], p[2]);
    orbit(c, 0, y, t * .09, 6, 4, p[1], p[2], true);
  } else if (e.kind === 'FIRE_WISP') {
    for (let j = -2; j <= 2; j++) {
      const h = 3 + Math.floor(1.6 * Math.cos(j + .24 * t)) + 2 - Math.abs(j);
      c.fillStyle = p[0]; c.fillRect(j, y - h, 1, h + 3);
      c.fillStyle = p[1]; c.fillRect(j, y - h + 2, 1, h);
    }
    diamond(c, 0, y, 2, 3, p[1], p[2]);
  } else {
    for (let d = -1; d <= 1; d += 2) {
      const flap = Math.round(Math.sin(t * .36) * 2);
      if (e.kind === 'FROST_MOTH') {
        for (let j = 1; j < 6; j++) {
          c.fillStyle = j === 5 ? p[0] : p[1];
          c.fillRect(j * d, y - Math.round(j * (.65 + flap * .3)), 1, 2 + (j >> 1));
          c.fillStyle = p[2]; c.fillRect(j * d, y - Math.round(j * (.65 + flap * .3)), 1, 1);
        }
        c.fillRect(d * 2, y + 2, 1, 2);
      } else {
        c.fillStyle = p[0]; c.fillRect(d * 4 - 1, y - 2, 3, 4);
        c.fillStyle = p[2]; c.fillRect(d * 4 - 2, y - 2, 4, 1);
        c.fillRect(d * 4, y + 2, 1, 3 + flap);
      }
    }
    c.fillStyle = p[0]; c.fillRect(-2, y - 2, 5, 5);
    c.fillStyle = p[1]; c.fillRect(-1, y - 2, 3, 2);
  }
  c.fillStyle = p[3]; c.fillRect(0, y, 2, 1);
}

function soft(c: Canvas, e: Enemy, p: Tones, t: number, b: number) {
  const slime = e.kind === 'OIL_SLIME', mist = e.kind === 'MIST_DAMPENER';
  const y = slime ? (e.charge ? 1 : b) : -1 - b;
  for (let j = -3; j <= 3; j += 2) {
    for (let k = 0; k < 4; k++) {
      const x = j + Math.round(Math.sin(t * .19 + j + k * .55));
      c.fillStyle = k === 3 ? p[2] : p[0]; c.fillRect(x, k + (slime ? 0 : 1), 2, 1);
    }
  }
  c.fillStyle = p[0]; c.fillRect(-4, y - 2, 8, 5); c.fillRect(-2, y - 3, 5, 1);
  c.fillStyle = e.stains.tarTicks && p !== white ? '#422e29' : p[1]; c.fillRect(-3, y - 2, 6, 4);
  c.fillStyle = p[2]; c.fillRect(-2, y - 2, 3, 1); c.fillRect(-3, y - 1, 1, 1);
  if (!slime) {
    c.fillRect(-5, y, 2, 2);
    c.fillRect(mist ? 3 : -4, y - 4, mist ? 2 : 1, 4);
    if (mist) c.fillRect(-5, y - 3, 2, 3);
  }
  c.fillStyle = p[3]; c.fillRect(1, y, 2, 1);
}

function armor(c: Canvas, e: Enemy, p: Tones, t: number, b: number) {
  const golem = e.kind === 'MASON_GOLEM', prism = e.kind === 'PRISM_TURRET';
  const h = Math.floor(e.height / 2), lift = Math.floor(e.charge / 11);
  for (let d = -1; d <= 1; d += 2) {
    const stride = golem && Math.abs(e.vx) > .04 ? Math.round(d * Math.sin(t * .32)) : 0;
    c.fillStyle = p[0]; c.fillRect(d * 3 - 2 + stride, 1, 4, h - 1);
    c.fillStyle = p[1]; c.fillRect(d * 3 - 2 + stride, 2, 3, 2);
    if (golem) {
      const hand = d === 1 ? -lift : b;
      c.fillStyle = p[0]; c.fillRect(d * 5 - 2, hand - 2, 4, 6);
      c.fillStyle = p[2]; c.fillRect(d * 5 - 2, hand - 2, 3, 1);
    }
  }
  c.fillStyle = p[0]; c.fillRect(-4, -3 + b, 8, 6);
  c.fillStyle = p[1]; c.fillRect(-3, -3 + b, 6, 4);
  if (prism) {
    diamond(c, 0, -2 + b, 5, 6, p[1], p[2]);
    orbit(c, 0, -2 + b, t * .05, 7, 3, p[1], p[3], true);
  } else {
    c.fillStyle = p[0]; c.fillRect(-3, b - 6, 6, 5);
    c.fillStyle = p[2]; c.fillRect(-3, b - 6, 6, 1); c.fillRect(-4, b - 1, 8, 1);
    if (!golem) c.fillRect(2, b - 4, 3 + lift, 2);
  }
  c.fillStyle = p[3]; c.fillRect(-1, b - 3, 2 + (lift & 1), 1 + Number(!!lift));
}

function carapace(c: Canvas, e: Enemy, p: Tones, t: number, b: number) {
  const acid = e.kind === 'ACID_CARRIER', ice = e.kind === 'ICE_CHARGER';
  const width = ice ? 11 : acid ? 9 : 7;
  for (let i = 0; i < 3; i++) {
    const stride = Math.round(Math.sin(t * (.16 + Math.min(.2, Math.abs(e.vx))) + i * 2));
    const x = i * 3 - 4;
    c.fillStyle = p[0]; c.fillRect(x, 0, 2, 3); c.fillRect(x + stride, 3, 2, 1);
    c.fillStyle = p[1]; c.fillRect(x, 1, 1, 2);
  }
  c.fillStyle = p[0]; c.fillRect(-width >> 1, -2 + b, width + 1, 4);
  c.fillStyle = p[1]; c.fillRect(-width >> 1, -2 + b, width, 2);
  if (ice) {
    for (let j = 0; j < 4; j++) diamond(c, j * 3 - 5, b - 2, 1, 4 - (j & 1), p[1], p[2]);
    c.fillStyle = p[2]; c.fillRect(4, -1, 3, 1); c.fillRect(6, -3, 1, 2);
  } else if (acid) {
    const swell = Math.floor(e.charge / 12);
    diamond(c, -1, -2 + b, 4 + swell, 4 + swell, p[1], p[2]);
    c.fillStyle = p[3]; c.fillRect(-2, b - 4, 2, 1);
  } else {
    c.fillStyle = p[1]; c.fillRect(-3, b - 3, 4, 2);
    c.fillStyle = e.fuse > 0 && e.tick % Math.max(2, e.fuse >> 3) < 2 ? p[3] : p[2];
    c.fillRect(-2, b - 3, 2, 2);
  }
  c.fillStyle = p[3]; c.fillRect(width >> 1, b - 1, 1, 1);
}

export function drawEnemySprites(c: Canvas, tick: number, mobs: readonly Enemy[], corpse = false) {
  for (let i = 0; i < mobs.length; i++) {
    const e = mobs[i];
    if (e.dead && !corpse) continue;
    const x = Math.floor(e.x + e.width / 2), y = Math.floor(e.y + e.height / 2);
    const t = tick + e.width * 17 + e.height * 7 + e.kind.charCodeAt(0);
    const b = Number(Math.sin(t * .14) > 0);
    const p = !corpse && hitWhite(e, e.hp, e.flash > 0) ? white : tones[e.kind];
    c.save();
    c.translate(x, y);
    if (e.elite && !corpse) elite(c, e, t);
    const scale = e.elite ? 1.2 : 1;
    c.scale(e.lastSide < 0 ? -scale : scale, scale);
    if (nativeKind(e.kind)) drawNative(c,e,t,p===white);
    else if (isInteractive(e.kind)) drawInteractive(c,e,p,t,b);
    else switch (e.kind) {
      case 'FIRE_WISP': case 'FROST_MOTH': case 'ARC_DRONE': case 'CRYSTAL_SPIRIT': flyers(c, e, p, t, b); break;
      case 'OIL_SLIME': case 'GAS_STALKER': case 'MIST_DAMPENER': soft(c, e, p, t, b); break;
      case 'MASON_GOLEM': case 'PRISM_TURRET': case 'STONE_TURRET': armor(c, e, p, t, b); break;
      default: carapace(c, e, p, t, b);
    }
    if (e.stains.brittleTicks && p !== white) diamond(c, -2, -2, 1, 3, '#63bdef', '#cafaff');
    c.restore();
    if (!corpse) drawContactHealth(c,e,x,y);
    const warn = corpse ? 0 : warningFraction(e);
    if (!warn) continue;
    const r = Math.ceil(Math.max(e.width, e.height) / 2) + 2;
    windup(c, x, y, r, warn, tick, e.elite ? 14 : 0);
    // Ground-independent high-contrast release indicator; never use red hue alone.
    const top = y - r - (e.elite ? 17 : 7);
    c.fillStyle = '#200f1b'; c.fillRect(x - 8, top - 1, 16, 4);
    c.fillStyle = '#ff855d'; c.fillRect(x - 7, top, 14, 2);
    c.fillStyle = reducedMotion() || warn < .82 ? '#ffe7a8' : '#fffdeb';
    c.fillRect(x - 7, top, Math.max(1, Math.ceil(14 * warn)), 2);
  }
}

export function drawEnemyNotices(ctx: Canvas, notices: readonly { text: string; x: number; y: number; ttl: number }[],
  worldWidth: number) {
  if (notices.length) {
    for (const n of notices) {
      const breach = n.text.startsWith('BREACH');
      const margin = breach ? 60 : 43;
      const x = Math.max(margin, Math.min(worldWidth - margin, n.x)),
        y = Math.max(8, n.y - 5 - (72 - n.ttl) * 0.12);
      worldLabel(ctx, n.text, x, y, 'notice', breach ? '#ffd333' : '#ffe08b');
    }
  }
}
