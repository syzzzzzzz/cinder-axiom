import { checkpointableRun } from '../gameplay/Ascension';
import type { GameSession } from './GameSession';
import { captureDungeonFrame } from './DungeonCheckpoint';
import { encodeDungeonFrame, type DungeonFrame } from './DungeonFrameEncoding';
import Encoder from './DungeonEncoder.worker?worker';
import type { EncodedFrame } from './DungeonEncoder.worker';
import { dungeonSaveStore } from './DungeonSaveStore';
import { PauseSaveQueue, type PauseSaveStatus } from './PauseSaveQueue';
import { t } from '../i18n/messages';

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
function pauseFeedback() {
  const note = document.createElement('output');
  note.id = 'pauseCheckpointStatus';
  note.setAttribute('role', 'status');
  note.hidden = true;
  document.getElementById('hubPauseTitle')?.after(note);
  const messages = {
    idle: '',
    saving: t('正在保存本局…请等待完成再退出。'),
    saved: t('本局已保存。'),
    failed: t('本次存档失败，未提交新进度。'),
  };
  return (value: PauseSaveStatus) => {
    note.dataset.saveState = value;
    note.textContent = messages[value];
    note.hidden = value === 'idle';
  };
}

type SaveTarget = {
  draftLevel?: number;
  dungeon: GameSession['dungeon'];
  world: GameSession['sim']['world'];
  layout: GameSession['dungeon']['layout'];
  expedition: GameSession['dungeon']['run']['expedition'];
};
export function createDungeonAutosave(session: GameSession) {
  const canSave = () => !session.loading && session.isDungeon() && !session.pendingStarter &&
    !session.benchmarkActive &&
    checkpointableRun(session.dungeon.run) && !session.dungeon.run.isSandboxed &&
    !session.dungeon.run.debugAssisted && !session.wizard.player.dead;
  function target(): SaveTarget | undefined {
    if (!canSave()) return;
    const dungeon = session.dungeon;
    return { dungeon, world: session.sim.world, layout: dungeon.layout, expedition: dungeon.run.expedition };
  }
  function current(request: SaveTarget) {
    return canSave() && request.dungeon === session.dungeon && request.world === session.sim.world &&
      request.layout === session.dungeon.layout && request.expedition === session.dungeon.run.expedition;
  }
  async function write(request: SaveTarget) {
    // Each request belongs to its original live run/floor, including while waiting for a stencil.
    for (let i = 0; i < 100 && !session.sim.airflow.stencil.checkpointReady; i++) {
      await new Promise<void>(done => setTimeout(done, 20));
      if (!current(request)) return false;
    }
    if (!current(request) || !session.sim.airflow.stencil.checkpointReady) return false;
    const packet = await compress(captureDungeonFrame({
      dungeon: session.dungeon, structures: session.structures, actorWake: session.actorWake,
      lore: session.lore.director.checkpoint(), options: session.runOptions,
      paused: session.paused && !session.resumeOnClose,
      discoveries: [...session.runDiscoveries], requestedIgnition: session.requestedIgnition,
    }, true));
    if (!current(request)) return false;
    return dungeonSaveStore.save(packet, () => current(request));
  }
  async function writeMilestone(request: SaveTarget) {
    if (request.draftLevel === undefined) return write(request);
    try { if (await write(request)) return true; } catch { /* One retry for a still-open, unchanged draft. */ }
    await new Promise<void>(done => setTimeout(done, 250));
    const run = request.dungeon.run;
    if (!current(request) || run.state !== 'ascend' || run.ascension.level !== request.draftLevel) return false;
    return write(request);
  }
  const queue = new PauseSaveQueue(current, writeMilestone, (job, explicit) => {
    if (!explicit && typeof requestIdleCallback === 'function') requestIdleCallback(job, { timeout: 1500 });
    else setTimeout(job, 0);
  }, pauseFeedback());
  function request() { queue.request(target(), true); }
  let savedDraft: GameSession['dungeon']['run']['ascension'] | undefined, savedLevel = -1;
  function tick() {
    const run = session.dungeon.run, draft = run.ascension;
    if (session.isDungeon() && run.state === 'ascend' && (draft !== savedDraft || draft.level !== savedLevel)) {
      const request = target();
      if (!request) return;
      savedDraft = draft; savedLevel = draft.level;
      queue.request({ ...request, draftLevel:draft.level }, false, true);
      return;
    }
    if (session.isDungeon() && session.sim.ticks % TICKS === 0) queue.request(target(), false);
  }
  return { tick, request };
}
