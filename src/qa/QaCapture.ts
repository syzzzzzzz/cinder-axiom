import type { GameSession } from '../game/GameSession';
import { storeDungeonFrame } from '../game/DungeonCheckpoint';
import { saveCheckpoint } from '../game/SimulationCheckpoint';
import { PROFILE_FRAMES } from '../ui/ProfilerSamples';

type QaBridge = {
  capture(): void;
  begin(): boolean;
  append(encoded: string): boolean;
  finish(): boolean;
  abort(): void;
};
declare global { interface Window { CinderQa?: QaBridge } }

export function observeQaErrors() {
  const errors: Array<{ at: string; kind: string; message: string }> = [];
  function record(kind: string, message: string) {
    if (errors.length === 20) errors.shift();
    errors.push({ at: new Date().toISOString(), kind, message: message.slice(0, 1200) });
  }
  function printable(value: unknown) {
    if (value instanceof Error) return value.stack ?? value.message;
    return typeof value === 'string' || typeof value === 'number' ? String(value) : '[非文本值]';
  }
  window.addEventListener('error', (e: Event) => {
    if (e instanceof ErrorEvent) record('error', printable(e.error ?? e.message));
    else if (e.target instanceof HTMLElement) record('resource', e.target.tagName);
  }, true);
  window.addEventListener('unhandledrejection', e => record('promise', printable(e.reason)));
  const original = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    record('console.error', args.map(printable).join(' '));
    original(...args);
  };
  return () => errors.slice();
}

export function qaContext(session: GameSession) {
  const p = session.wizard.player, prof = session.profiler;
  const frameMs = Array.from({ length: prof.count }, (_, i) =>
    prof.frame[(prof.head + PROFILE_FRAMES - prof.count + i) % PROFILE_FRAMES]);
  return {
    mode: session.mode, tick: session.sim.ticks,
    depth: session.isDungeon() ? session.dungeon.run.floor : null,
    biome: session.isDungeon() ? session.dungeon.run.biomeId : null,
    seed: session.isDungeon() ? session.dungeon.run.seed : null,
    player: session.isWizard() ? { x: p.x, y: p.y, hp: p.hp } : null,
    viewport: { width: innerWidth, height: innerHeight, dpr: devicePixelRatio },
    worldViewport: { ...session.viewport }, frameMs, profiler: prof.snapshot(),
  };
}

export async function qaSnapshot(session: GameSession) {
  const sim = session.sim, tick = sim.ticks, stencil = sim.airflow.stencil;
  const deadline = performance.now() + 450;
  while (!stencil.checkpointReady && performance.now() < deadline)
    await new Promise(resolve => setTimeout(resolve, 16));
  if (session.sim !== sim || sim.ticks !== tick) throw Error('游戏现场已变化');
  const dungeon = session.isDungeon() && !session.pendingStarter &&
    session.dungeon.run.state === 'playing' && !session.wizard.player.dead;
  const bytes = dungeon ? await storeDungeonFrame({
    dungeon: session.dungeon, structures: session.structures, actorWake: session.actorWake,
    lore: session.lore.director.checkpoint(), options: session.runOptions,
    paused: true, discoveries: [...session.runDiscoveries], requestedIgnition: session.requestedIgnition,
  }, true) : await saveCheckpoint(sim, session.structures, {}, true, true);
  return {
    snapshot: new Blob([new Uint8Array(bytes)], { type: 'application/octet-stream' }),
    snapshotKind: dungeon ? 'dungeon' as const : 'kernel' as const,
  };
}

async function deviceFrame() {
  const bridge = window.CinderQa;
  if (!bridge) return null;
  const payload = await new Promise<string>((resolve) => {
    const timer = setTimeout(() => finish(''), 1200);
    function receive(event: Event) {
      const data: unknown = (event as CustomEvent).detail;
      finish(typeof data === 'string' ? data : '');
    }
    function finish(value: string) {
      clearTimeout(timer);
      window.removeEventListener('cinder:qa-frame', receive);
      resolve(value);
    }
    window.addEventListener('cinder:qa-frame', receive, { once: true });
    try { bridge.capture(); } catch { finish(''); }
  });
  if (!payload) return null;
  return new Blob([Uint8Array.from(atob(payload), c => c.charCodeAt(0))], { type: 'image/jpeg' });
}

async function canvasFrame() {
  const output = document.createElement('canvas');
  const scale = Math.min(devicePixelRatio, 1440 / Math.max(innerWidth, innerHeight, 1));
  output.width = Math.max(1, Math.round(innerWidth * scale));
  output.height = Math.max(1, Math.round(innerHeight * scale));
  const ctx = output.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#0b1017';
  ctx.fillRect(0, 0, output.width, output.height);
  ctx.scale(scale, scale);
  ctx.imageSmoothingEnabled = false;
  for (const layer of document.querySelectorAll<HTMLCanvasElement>('#stage canvas')) {
    const box = layer.getBoundingClientRect(), style = getComputedStyle(layer);
    if (!box.width || !box.height || style.visibility !== 'visible' || style.display === 'none') continue;
    ctx.globalAlpha = Number(style.opacity);
    ctx.drawImage(layer, box.x, box.y, box.width, box.height);
  }
  return new Promise<Blob | null>(resolve => output.toBlob(resolve, 'image/jpeg', .84));
}

export async function qaImage() {
  const device = await deviceFrame().catch(() => null);
  if (device) return { image: device, imageMode: 'device' as const };
  const canvas = await canvasFrame().catch(() => null);
  return { image: canvas, imageMode: canvas ? 'canvas' as const : 'unavailable' as const };
}
