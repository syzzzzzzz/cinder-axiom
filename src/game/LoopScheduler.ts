import { inIntro } from '../ui/DialogueDirector';
import { reducedMotion } from '../ui/MotionPreference';
import { createProfilerHUD } from '../ui/ProfilerHUD';
import type { GameSession } from './GameSession';
import type { GameHud } from './GameHud';
import type { SceneView } from './SceneView';
import type { GameAudio } from './GameAudio';
import type { SceneEvents } from './SceneEvents';
import type { RuntimeActions } from './RuntimeActions';
import * as ui from '../ui/HUD';

import { menuDelta, snapDisplayDelta, type FrameClock } from './FrameClock';
import type { PerformanceRuntime } from './PerformanceRuntime';
import type { RunTelemetry } from './RunTelemetry';
/** At most five fixed ticks per frame. Hit-stop and death clocks do not depend on GPU throughput. */
export function createLoopScheduler(
  session: GameSession,
  hud: GameHud,
  view: SceneView,
  audio: GameAudio,
  events: SceneEvents,
  clock: FrameClock,
  actions: Pick<RuntimeActions, 'tick' | 'stopInput' | 'showWorldState'>,
  telemetry: RunTelemetry,
  performanceRuntime: PerformanceRuntime,
  updateInput?: () => void,
) {
  const phaseTiming = ui.get('phaseTiming');
  const playheadFps = document.getElementById('playheadFps');
  const profiler = session.profiler;
  const paintProfiler = createProfilerHUD(ui.get('profilerHUD'), profiler, view.getGpuMetrics);
  let primed = false;
  let last = performance.now(),
    fpsAt = last,
    frames = 0;
  function sampleTick() {
    const totals = session.metrics;
    const before = session.sim.ticks;
    const start = performance.now();
    actions.tick();
    const ran = session.sim.ticks !== before;
    if (ran) view.sampleProbes();
    const thermal = ran ? session.sim.phaseMs.thermal : 0;
    const airflow = ran ? session.sim.phaseMs.airflow : 0;
    if (ran) profiler.tick(session.sim.phaseMs.ca, thermal, airflow);
    const remaining = Math.max(0, performance.now() - start - thermal - airflow);
    totals.stepMs = totals.stepMs * 0.82 + remaining * 0.18;
    totals.thermalMs = totals.thermalMs * 0.82 + thermal * 0.18;
    totals.airflowMs = totals.airflowMs * 0.82 + airflow * 0.18;
  }
  function shouldStop() {
    return (
      session.paused || document.hidden || inIntro() ||
      (session.isDungeon() && !reducedMotion() && (session.dungeon.juice.hitStopped || session.lore.dramaFrozen))
    );
  }
  function frame(now: number) {
    if (session.loading) {
      // An unfinished floor has no playable actors. Never step, draw or catch up its loading time.
      primed = false;
      last = fpsAt = now;
      frames = 0;
      clock.reset();
      requestAnimationFrame(frame);
      return;
    }
    if(!inIntro()) updateInput?.();
    telemetry.sync();
    // The benchmark owns a different world and context; don't render the current game underneath.
    if (session.benchmarkActive) {
      last = fpsAt = now;
      frames = 0;
      primed = false;
      clock.reset();
      requestAnimationFrame(frame);
      return;
    }
    const rawDelta = Math.max(0, now - last), delta = Math.min(100, rawDelta);
    performanceRuntime.frame(now, rawDelta, primed && !inIntro());
    profiler.begin();
    last = now;
    frames++;
    const tickBefore = session.sim.ticks;
    const juice = session.isDungeon() ? session.dungeon.juice : null,
      p = session.wizard.player;
    if (juice) juice.frame(performance.now(), p.x + p.width / 2, p.y + p.height / 2);
    if (juice?.deathReportReady && !session.deathShown) {
      session.deathShown = true;
      session.paused = true;
      clock.reset();
      actions.stopInput();
      hud.hub.setDeath(session.dungeon.accidentReport());
      actions.showWorldState();
    }
    const rate = session.isMenu() ? 1 : session.timeScale;
    const bossAge = session.isDungeon() ? session.dungeon.enemies.deaths.bossAge : -1;
    const effRate = reducedMotion() ? rate : rate * (juice?.deathScale ?? 1) * (bossAge >= 0 && bossAge < 9 ? .25 : 1);
    // Skipped generation frames are not a backlog of game time.
    const playableDelta = !primed && session.isDungeon() ? Math.min(delta, 1000 / 60) : delta;
    const stepDelta = session.isMenu() ? menuDelta(delta) : snapDisplayDelta(playableDelta, effRate);
    clock.advance(stepDelta, effRate, shouldStop, sampleTick);
    const drawStart = performance.now();
    view.render(now, delta, tickBefore, hud);
    session.lore.frame(now);
    hud.onboarding.render();
    const renderMs = performance.now() - drawStart;
    if (session.metrics.activeChunks !== session.sim.dirty.curr.count) {
      session.metrics.activeChunks = session.sim.dirty.curr.count;
      ui.active.textContent = String(session.metrics.activeChunks);
    }
    if (now - fpsAt >= 500) {
      events.eventText();
      audio.showAudio();
      session.metrics.fps = Math.round((frames * 1000) / (now - fpsAt));
      ui.fps.textContent = String(session.metrics.fps);
      if (playheadFps) {
        const gpu = view.getGpuMetrics();
        const mode = (ui.canvas.dataset.lightingBackend ?? 'rc').toUpperCase();
        const gpuText = gpu?.gpuTotalMs ? ` · GPU ${gpu.gpuTotalMs.toFixed(1)}ms` : '';
        playheadFps.textContent = `${session.metrics.fps} FPS · ${mode}${gpuText}`;
      }
      if (session.debugBar) {
        const timing = session.metrics;
        phaseTiming.textContent =
          `${timing.stepMs.toFixed(2)} / ${timing.thermalMs.toFixed(2)} / ` +
          `${timing.airflowMs.toFixed(2)} / ${timing.renderMs.toFixed(2)}`;
      }
      frames = 0;
      fpsAt = now;
    }
    session.metrics.renderMs =
      session.metrics.renderMs * 0.82 + renderMs * 0.18;
    audio.flushAudio(now, session.sim.ticks !== tickBefore);
    if (!document.hidden) {
      const r = session.sim.dirty.curr;
      profiler.activeChunksPct = 100 * r.count / r.x1.length;
      profiler.particles = session.sim.particles.count;
      profiler.audioNodes = audio.sound.activeAudioNodes;
      profiler.backend = ui.canvas.dataset.lightingBackend ??
        (session.metrics.renderer === 'Canvas 2D' ? 'canvas' : 'unavailable');
      if (primed && rawDelta > 0) profiler.record(rawDelta, renderMs);
      primed = true;
      paintProfiler(now, session.debugBar);
    }
    requestAnimationFrame(frame);
  }

  document.addEventListener('visibilitychange', () => {
    clock.reset();
    primed = false;
    last = performance.now();
    fpsAt = last;
    frames = 0;
    if (document.hidden) {
      session.wizard.stop();
      audio.flushAudio(last, false);
    }
  });

  return { start: () => requestAnimationFrame(frame), sampleTick };
}
