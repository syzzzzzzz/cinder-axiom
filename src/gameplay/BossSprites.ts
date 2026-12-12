import { diamond, hitWhite, orbit, windup } from './SpriteSignals';

type Canvas = CanvasRenderingContext2D;
const tau = Math.PI * 2;
interface Actor {
  readonly hp: number;
  readonly shellHp: number;
  readonly telegraphTicks: number;
  readonly overloadTicks: number;
  readonly phase: number;
}

function furnaceBody(c: Canvas, actor: Actor, tick: number, flash: boolean) {
  const iron = flash ? '#ffffff' : '#352335';
  const bronze = flash ? '#ffffff' : '#ba745b';
  const hot = flash ? '#ffffff' : actor.overloadTicks ? '#84efff' : '#ff9f4a';
  const spread = Math.round(2 * Math.sin(tick * .09)) + Number(actor.telegraphTicks > 0) * 3;
  const teeth = Math.ceil(actor.shellHp / 50);
  for (let y = -34; y <= 34; y += 2) {
    const r = Math.floor(Math.sqrt(35 ** 2 - y * y));
    c.fillStyle = flash ? '#ffffff' : y < -16 ? '#a06163' : y < 16 ? '#6e424d' : '#452938';
    c.fillRect(-r, y, r * 2, 2);
  }
  // Articulated bellows and hot piston joints on both flanks.
  for (let d = -1; d <= 1; d += 2) {
    const x = (31 + spread) * d;
    c.fillStyle = iron; c.fillRect(x - 6, -13, 12, 29);
    c.fillStyle = bronze; c.fillRect(x - 5, -12, 10, 5); c.fillRect(x - 5, 7, 10, 6);
    for (let j = 0; j < 4; j++) {
      c.fillStyle = j % 2 ? hot : bronze;
      c.fillRect(x - 4 + d * (j & 1), -6 + 3 * j, 9, 2);
    }
    c.fillStyle = hot;
    c.fillRect(x - 2, -11, 4, 3);
    c.fillRect(x - 2, 9, 4, 3);
  }
  for (let i = 0; i < 6; i++) {
    c.save(); c.rotate(tau * i / 6);
    c.fillStyle = iron; c.fillRect(-7, -32, 14, 10);
    if (i < teeth) {
      c.fillStyle = bronze; c.fillRect(-9, -37, 18, 10);
      c.fillStyle = flash ? '#ffffff' : '#f4be86'; c.fillRect(-8, -37, 16, 2);
      c.fillStyle = iron; c.fillRect(-6, -33, 3, 3); c.fillRect(3, -33, 3, 3);
    } else {
      c.fillStyle = hot; c.fillRect(-2, -31, 4, 7 + spread);
    }
    c.restore();
  }
  c.fillStyle = iron; c.fillRect(-24, -14, 48, 28); c.fillRect(-19, -18, 38, 36);
  c.fillStyle = hot; c.fillRect(-20, -10 - spread, 40, 20 + spread * 2);
  for (let k = -3; k < 4; k++) {
    c.fillStyle = iron;
    const depth = teeth ? 12 : 6 + Math.round(Math.sin(k + tick * .18) * 2);
    c.fillRect(6 * k, -13, 2, depth); c.fillRect(6 * k, 13 - depth, 2, depth);
  }
  if (!teeth) diamond(c, 0, 0, 7, 9, hot, flash ? '#ffffff' : '#ffedb2');
}

function armature(c: Canvas, actor: Actor, tick: number, flash: boolean, bz: number) {
  const dark = flash ? '#ffffff' : '#201d35', cool = flash ? '#ffffff' : '#93c7d8';
  const hot = flash ? '#ffffff' : '#ff905a';
  const live = flash ? '#ffffff' : actor.phase === 3 ? hot : bz < 0 ? '#f69fad' : '#91fff6';
  const gap = Math.round(Math.sin(tick * .13) * 2);
  const spin = tick * (actor.phase === 2 ? .055 : .014);
  orbit(c, 0, 0, spin, 46, 9, cool, live, false);
  diamond(c, 0, 0, 36, 39, dark, flash ? '#ffffff' : '#425176');
  for (let i = 0; i < 8; i++) {
    c.save(); c.rotate(i * tau / 8 + spin * .5);
    const y = -34 + (i % 2 === 0 ? gap : -gap);
    c.fillStyle = dark; c.fillRect(-8, y - 3, 16, 19);
    c.fillStyle = actor.phase === 3 ? hot : cool;
    c.fillRect(-6, y - 2, 12, actor.phase === 3 ? 6 : 16);
    c.fillStyle = dark; c.fillRect(-4, y, 8, 4);
    c.fillStyle = live; c.fillRect(-3, y + 1, 6, 2);
    if (actor.phase !== 3) {
      c.fillRect(-4, y + 7, 8, 1); c.fillRect(-4, y + 9, 8, 1);
    }
    c.restore();
  }
  diamond(c, 0, 0, 18, 20, dark, dark);
  diamond(c, 0, 0, 12 + gap, 17, live, flash ? '#ffffff' : '#e9fff9');
  if (actor.phase !== 3) {
    for (let i = 0; i < actor.shellHp; i++) {
      c.fillStyle = dark; c.fillRect(-12, -7 + i * 6, 24, 3);
    }
  }
  orbit(c, 0, 0, spin, 46, 9, cool, live, true);
}

/** Local origin = actual center. Shell counts are those of intact plates/regulators, not a cosmetic timer. */
export function drawBossBody(c: Canvas, actor: Actor, tick: number, faraday: boolean, bz = 0, stormWarn = 0) {
  const flash = hitWhite(actor, actor.hp + actor.shellHp);
  if (faraday) armature(c, actor, tick, flash, bz);
  else furnaceBody(c, actor, tick, flash);
  if (actor.telegraphTicks) windup(c, 0, 0, 40, actor.telegraphTicks / 42, tick);
  if (stormWarn) windup(c, 0, 39, 6, stormWarn / 45, tick);
}
