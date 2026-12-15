import type { GameSession } from './GameSession';
import { captureDungeonFrame } from './DungeonCheckpoint';
import { encodeDungeonFrame, type DungeonFrame } from './DungeonFrameEncoding';
import Encoder from './DungeonEncoder.worker?worker';
import type { EncodedFrame } from './DungeonEncoder.worker';
import { dungeonSaveStore } from './DungeonSaveStore';

const TICKS = 600;

// Capture a single tick atomically. Only the detached copies go to the encoder, never live world views.
function compress(frame: DungeonFrame) {
  let worker: Worker;
  try { worker = new Encoder(); }
  catch { return encodeDungeonFrame(frame); }
  return new Promise<Uint8Array>((resolve, reject) => {
    const timer = setTimeout(() => fail(new Error('Save encoder timeout')), 60000);
    function close() { clearTimeout(timer); worker.terminate(); }
    function fail(error: unknown) { close(); reject(error); }
    worker.onmessage = ({ data }: MessageEvent<EncodedFrame>) => {
      close();
      if (data instanceof Uint8Array && data.length) resolve(data);
      else reject(new Error('Invalid save packet'));
    };
    worker.onerror = error => { error.preventDefault(); fail(error); };
    worker.onmessageerror = fail;
    const buffers = frame.kernel.sections.map(s => s.bytes.buffer);
    buffers.push(frame.graph.data.buffer, frame.graph.descriptor.buffer);
    try { worker.postMessage(frame, [...new Set(buffers)]); }
    catch (error) { fail(error); }
  });
}
export function createDungeonAutosave(session: GameSession) {
  let pending = false;
  const canSave = () => !session.loading && session.isDungeon() && !session.pendingStarter &&
    !session.benchmarkActive &&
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
      const packet = await compress(captureDungeonFrame({
        dungeon: session.dungeon, structures: session.structures, actorWake: session.actorWake,
        lore: session.lore.director.checkpoint(), options: session.runOptions,
        paused: session.paused && !session.resumeOnClose,
        discoveries: [...session.runDiscoveries], requestedIgnition: session.requestedIgnition,
      }, true));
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
