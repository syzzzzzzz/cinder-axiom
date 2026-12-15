import { recordCast } from './RunTelemetry';
import { inIntro } from '../ui/DialogueDirector';
import { pushActor } from '../gameplay/WaveImpulse';
import type { GameSession } from './GameSession';
import type { GameHud } from './GameHud';
import type { GameAudio } from './GameAudio';
import type { SceneEvents } from './SceneEvents';
import type { FrameClock } from './FrameClock';
import type { RuntimeActions } from './RuntimeActions';
import { stepMenuScene } from '../ui/MenuScene';
import * as ui from '../ui/HUD';
import { tickShowcase } from '../ui/Presets';
import { CHANNELS, HYDROSTATIC_LAB, readHydrostaticFixture } from '../physics/HydrostaticFixtures';
import { hydrostaticFor } from '../physics/HydrostaticPressure';
/** Advances the current mode one fixed 60 Hz tick; physics, actor and audio-event ordering is deterministic. */
export function createGameStep(
  session: GameSession,
  hud: GameHud,
  audio: GameAudio,
  events: SceneEvents,
  clock: FrameClock,
  actions: Pick<RuntimeActions, 'toggle' | 'showWorldState' | 'tryIgnition'>,
) {
  function trainingImpact(kind:'blast'|'crystal',x:number,y:number,_strength:number,radius=0) {
    if(kind==='blast'&&session.training&&session.sim.explosions.transferMomentum)
      pushActor(session.wizard.player,x,y,radius,3);
  }
  function tick() {
    if (session.pendingStarter || inIntro()) return;
    const blasts=session.sim.explosions;
    if(session.training&&!session.isDungeon()&&!blasts.onImpact)blasts.onImpact=trainingImpact;
    else if(!session.training&&blasts.onImpact===trainingImpact)blasts.onImpact=undefined;
    if (
      session.isDungeon() &&
      session.dungeon.run.state !== 'playing' &&
      session.dungeon.run.state !== 'dead'
    )
      return;
    const wake = session.actorWake, w = session.sim.world;
    wake.begin(w);
    if (session.isDungeon()) {
      session.dungeon.updateWindow();
      for (const mob of session.dungeon.enemies.audioTargets) if (!mob.dead) wake.enter(mob, w.chunks);
    }
    if (session.isWizard()) wake.enter(session.wizard.player, w.chunks);
    wake.end();
    if (session.isPuzzle()) {
      const statusBefore = session.puzzle.status;
      if (session.demo.active) {
        const sequence = session.demo.steps;
        while (
          session.demo.cursor < sequence.length &&
          sequence[session.demo.cursor].tick === session.puzzle.elapsed
        ) {
          const a = sequence[session.demo.cursor++];
          if (!session.puzzle.toolLine(a.tool, a.x1, a.y1, a.x2, a.y2, a.radius)) {
            session.puzzle.pause();
            ui.get('puzzleResults').textContent =
              '参考解法在第 ' + a.tick + ' 步未能放置材料，请重置后重试。';
            break;
          }
        }
      }
      session.puzzle.step();
      if (statusBefore !== 'won' && session.puzzle.status === 'won')
        audio.sound.stinger('puzzleWin');
      if (session.puzzle.status !== 'running') {
        session.paused = true;
        clock.reset();
        actions.showWorldState();
      }
    } else {
      session.sim.dispersion = ui.dispersion.valueAsNumber;
      if (session.isMenu()) stepMenuScene(session.sim);
      if (session.showcaseId) tickShowcase(session.sim, session.showcaseId);
      session.sim.step();
      if (session.showcaseId === HYDROSTATIC_LAB && session.sim.ticks % 30 === 0) {
        const w = session.sim.world, p = hydrostaticFor(w), f = readHydrostaticFixture(w);
        const head = p?.pressureAt(CHANNELS.damGauge, CHANNELS.bottom - 1);
        const label = head === undefined || !p ? '压力耦合已关闭'
          : '坝底静水压 ' + head.toFixed(1) + '（求解器单位 · ' + p.backend.toUpperCase() + '）';
        hud.hint.textContent = '双管高差 ' + f.difference + ' px · 接水池 ' + f.spill + ' 格 · ' + label;
      }
    }
    session.structures.step(session.isWizard()?session.wizard.player:undefined,
      session.isDungeon()?session.dungeon.enemies.audioTargets:undefined);
    session.overlayDirty = true;
    session.metrics.ticks = session.sim.ticks;
    if (session.isDungeon()) {
      const pending = session.scriptedCast;
      session.scriptedCast = null;
      const jump = session.wizard.input.thrust || session.wizard.input.thrustTap;
      const stateBefore = session.dungeon.run.state,
        castBefore = session.wizard.wands.casts;
      if (pending) {
        session.wizard.resetCast();
        session.wizard.wands.withDemoFireball(pending.slot, () => {
          session.wizard.fireTap = true;
          session.dungeon.step();
        });
        hud.wizardHUD.sync();
      } else session.dungeon.step();
      recordCast(session.dungeon,session.wizard.wands.casts-castBefore);
      hud.onboarding.tick(jump, session.wizard.wands.casts > castBefore);
      session.lore.step();
      audio.afterCombat(castBefore);
      if (stateBefore === 'playing' && (session.dungeon.run.state as string) === 'dead')
        audio.sound.stinger('death');
      if (session.dungeon.picked) {
        const p = session.wizard.player;
        audio.sound.pickup(session.dungeon.picked,p.x,p.y);
        session.dungeon.picked = 0;
      }
      if (
        session.dungeon.run.state !== 'playing' &&
        session.dungeon.run.state !== 'dead' &&
        !session.paused
      )
        actions.toggle();
    } else if (session.isWizard()) session.wizard.step(session.sim);
    if (!session.isMenu() && session.requestedIgnition && session.sim.ticks % 6 === 0)
      actions.tryIgnition();
    audio.sampleMaterial();
    events.sample();
  }

  return tick;
}
