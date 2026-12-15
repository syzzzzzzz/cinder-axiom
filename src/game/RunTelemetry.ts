import { inIntro } from '../ui/DialogueDirector';
import { conclude, abandon } from '../gameplay/meta/Campaign';
import { writeDebrief } from '../ui/MetaUnlockModal';
import type { GameSession } from './GameSession';
import type { runBenchmark } from './BenchmarkRunner';
import { createBrowserTelemetry } from '../telemetry/TelemetryClient';
import { mountTelemetrySettings } from '../telemetry/TelemetrySettings';

type BenchmarkReport = Awaited<ReturnType<typeof runBenchmark>>;

/** Keep visit/run accounting at the mode boundary, outside simulation and independent of the FPS counter. */
export function createRunTelemetry(session: GameSession) {
  const client = createBrowserTelemetry();
  session.dungeon.onScrollPicked = (id) => pick(id, 'cache');
  const host = document.getElementById('hubTelemetry');
  if (host) mountTelemetrySettings(client, host);
  let entered = false;
  let tally = { kills: 0, environment: 0, breach: 0, backdraft: 0, chain: 0 };

  function begin() {
    const run = session.dungeon.run;
    if (entered || !session.runOptions.recordPlaytest || run.debugAssisted || run.isSandboxed) return;
    entered = true;
    tally = { kills: 0, environment: 0, breach: 0, backdraft: 0, chain: 0 };
    const kit = session.runOptions.starterKit;
    client.start(run.floor, run.biomeId, kit === 'oil' || kit === 'storm' ? kit : undefined);
  }

  function sync() {
    const dungeon = session.dungeon, run = dungeon.run, p = dungeon.runKillKinds;
    if (run.state==='dead' && run.campaign && !run.campaign.settled && conclude(dungeon,'death'))
      writeDebrief(dungeon,document.getElementById('deathMeta'));
    if (!entered) return;
    if (run.debugAssisted || run.isSandboxed) {
      client.discard();
      entered = false;
      return;
    }
    client.location(run.floor, run.biomeId);
    const env = Math.max(0, run.envKills - tally.environment);
    const breach = Math.min(env, Math.max(0, p.breach - tally.breach));
    const backdraft = Math.min(env - breach, Math.max(0, p.backdraft - tally.backdraft));
    const chain = Math.min(env - breach - backdraft, Math.max(0, p.chain - tally.chain));
    const direct = Math.max(0, run.kills - tally.kills - env);
    client.kill('direct', direct);
    client.kill('environment', env - breach - backdraft - chain);
    client.kill('physicalChain', chain);
    client.kill('breach', breach);
    client.kill('backdraft', backdraft);
    tally = { kills: run.kills, environment: run.envKills, breach: p.breach, backdraft: p.backdraft, chain: p.chain };
    if (run.state === 'dead' || run.state === 'victory') {
      client.finish(run.state === 'dead' ? 'death' : 'victory');
      entered = false;
    } else client.setPlaying(run.state === 'playing' && !session.paused && !session.benchmarkActive &&
      !session.pendingStarter && !document.hidden && !inIntro());
  }

  function leave() {
    sync();
    if (session.isDungeon()) abandon(session.dungeon);
    if (entered) client.finish('abandoned');
    entered = false;
  }

  function pick(id: string, source: 'shrine' | 'cache' = 'shrine') {
    if (entered && !session.dungeon.run.debugAssisted && !session.dungeon.run.isSandboxed) client.pick(id, source);
  }

  function benchmark(report: BenchmarkReport) {
    const gpu = report.hardware;
    client.benchmark({
      renderer: gpu.unmaskedRenderer ?? '',
      hardwareAccelerated: gpu.hardwareAccelerated,
      gpuTimingSupported: gpu.gpuTimingSupported,
      gpuTotalMs: report.replay.rc?.gpu.gpuTotalMs.p95 ?? null,
      cpuSubmitMs: report.replay.rc?.cpuSubmitMs.p95 ?? null,
    });
  }

  return { begin, sync, leave, pick, benchmark };
}
export function recordCast(d:GameSession['dungeon'],delta:number) {
  if(delta<1) return;
  const w=d.wizard.wands,id=w.slots[w.selected]?.rig?.CHASSIS;
  const tally=d.run.expedition.chassis;
  if(id) tally[id]=(tally[id]??0)+delta;
}
export type RunTelemetry = ReturnType<typeof createRunTelemetry>;
