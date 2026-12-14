import type { GameSession } from './GameSession';
import { storeDungeonFrame } from './DungeonCheckpoint';
import { dungeonSaveStore } from './DungeonSaveStore';

const TICKS = 600;
export function createDungeonAutosave(session: GameSession) {
  let pending = false;
  const canSave = () => session.isDungeon() && !session.pendingStarter && !session.benchmarkActive &&
    session.dungeon.run.state === 'playing' && !session.dungeon.run.isSandboxed &&
    !session.dungeon.run.debugAssisted && !session.wizard.player.dead;
  async function write() {
    try {
      if (!canSave()) return;
      const world = session.sim.world;
      // Wait for the worker's transferable buffers. An idle worker is transport, not saved state.
      for (let i = 0; i < 100 && !session.sim.airflow.stencil.checkpointReady; i++) {
        await new Promise<void>(done => setTimeout(done, 20));
        if (!canSave() || session.sim.world !== world) return;
      }
      if (!session.sim.airflow.stencil.checkpointReady) return;
      const packet = await storeDungeonFrame({
        dungeon: session.dungeon, structures: session.structures, actorWake: session.actorWake,
        lore: session.lore.director.checkpoint(), options: session.runOptions,
        paused: session.paused && !session.resumeOnClose,
        discoveries: [...session.runDiscoveries], requestedIgnition: session.requestedIgnition,
      }, true);
      if (canSave() && session.sim.world === world) await dungeonSaveStore.save(packet);
    } catch {
      // A busy structural edit or inaccessible storage cannot erase a verified previous save.
    } finally {
      pending = false;
    }
  }
  function request() {
    if (pending || !canSave()) return;
    pending = true;
    if (typeof requestIdleCallback === 'function') requestIdleCallback(() => void write(), { timeout: 1500 });
    else setTimeout(() => void write(), 0);
  }
  function tick() {
    if (session.isDungeon() && session.sim.ticks % TICKS === 0) request();
  }
  return { tick, request };
}
