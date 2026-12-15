import type { GameSession } from './GameSession';
import type { PublicState } from './GameTypes';
import { countActivePixels, getShowcase } from '../ui/Presets';
/** Public snapshots deliberately copy arrays so debug clients cannot mutate live simulation state. */

export function gameState(session: GameSession): PublicState {
  const p = session.wizard.player,
    w = session.sim.world,
    t = session.isDungeon() ? session.dungeon.tower : null;
  return {
    paused: session.paused,
    loading: !!session.loading,
    waitingForStarter: session.pendingStarter,
    ticks: session.sim.ticks,
    showcase: session.showcaseId && getShowcase(session.showcaseId)
      ? {
          id: session.showcaseId,
          age: session.sim.ticks,
          activeMobilePixels: countActivePixels(session.sim),
          activeChunks: session.sim.dirty.curr.count,
        }
      : null,
    depth: session.isDungeon() ? session.dungeon.run.floor : null,
    biomeId: session.isDungeon() ? session.dungeon.run.biomeId : null,
    mutatorIds: session.isDungeon() ? [...session.dungeon.run.mutatorIds] : [],
    mode: session.mode,
    puzzleState: session.isPuzzle()
      ? {
          level: session.puzzle.level.id,
          status: session.puzzle.status,
          ticks: session.puzzle.elapsed,
          quota: { ...session.puzzle.remaining },
        }
      : null,
    worldWidth: w.width,
    worldHeight: w.height,
    viewport: {
      x: session.viewport.x,
      y: session.viewport.y,
      width: session.viewport.width,
      height: session.viewport.height,
    },
    player: session.isWizard() ? { x: p.x, y: p.y, hp: p.hp } : null,
    location: t?.testSpot,
    rooms: t?.rooms.length ?? 0,
    weakPoints: t?.weakPoints.length ?? 0,
    landmark: t?.landmark ? { ...t.landmark } : null,
    boss: session.isDungeon() ? session.dungeon.boss?.snapshot() ?? null : null,
    explosions: session.sim.frameEvents.explosionCount,
    stepMs: session.metrics.stepMs,
    fps: session.metrics.fps,
    state: session.isDungeon() ? session.dungeon.run.state : null,
    isSandboxed: session.isDungeon() && session.dungeon.run.isSandboxed,
  };
}
