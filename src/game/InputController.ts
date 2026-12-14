import { creditInteraction } from '../progression/DiscoverySignals';
import { nearbyStation } from '../gameplay/DungeonRigging';
import { mountCastGuard } from '../input/CastGuard';
import { GamepadControls } from '../input/GamepadControls';
import { mountKeyBindings } from '../input/KeyBindings';
import { bindLessonKeys } from '../gameplay/DungeonLesson';
import { supportsBossInteraction } from '../gameplay/DungeonBossHost';
import { DungeonCombat } from '../gameplay/DungeonCombat';
import { VaultScene } from '../gameplay/DungeonVaultPlacement';
import { mountTouchControls } from '../input/TouchControls';
import { adjacentTimeScale, cameraShortcut } from './TimeScale';
import { bindTimeControls, showsTimeControls } from '../ui/TimeControls';
import type { GameSession } from './GameSession';
import type { GameHud } from './GameHud';
import type { GameAudio } from './GameAudio';
import type { RuntimeActions } from './RuntimeActions';
import { AIR, WATER } from '../core/materials';
import * as ui from '../ui/HUD';
/** Routes keyboard and captured pointer input. Convert CSS client positions to clipped world pixels exactly once. */
export function createInputController(
  session: GameSession,
  hud: GameHud,
  audio: GameAudio,
  actions: Pick<
    RuntimeActions,
    | 'toggle'
    | 'startRoguelike'
    | 'toggleDebugBar'
    | 'resumeGame'
    | 'showPauseMenu'
    | 'resetPuzzle'
    | 'togglePuzzle'
    | 'enterPortal'
    | 'loadLab'
    | 'tick'
  >,
  cycleScienceView: () => void,
  resize: (width: number, height: number) => void,
  captureProbe?: (x: number, y: number) => boolean,
) {
  const spellMode = () => session.isWizard() && !session.wizard.paint &&
    !(session.isDungeon() && hud.hub.drawerOpen);
  const guard = mountCastGuard(ui.canvas, spellMode, () => {
    touch.cancelCast();
    bindings.cancelCast();
    pad.cancelCast();
    if (spellMode() && session.brush.pointer >= 0) {
      if (ui.canvas.hasPointerCapture(session.brush.pointer))
        ui.canvas.releasePointerCapture(session.brush.pointer);
      session.brush.pointer = -1;
    }
    session.wizard.resetCast();
  });
  const touch = mountTouchControls(session, hud, { ...actions, stopInput }, ui.canvas, resize);
  const bindings = mountKeyBindings();
  bindLessonKeys(action => document.body.classList.contains('touch-enabled')
    ? (action === 'fill' ? '药瓶' : '施法') : bindings.get(action).replace(/^Key/, ''));
  const pad = new GamepadControls(bindings, action => {
    const w = session.wizard.wands, d = session.dungeon;
    if (action === 'pause') return session.pausedByMenu ? actions.resumeGame() : actions.showPauseMenu();
    if (action === 'prev' || action === 'next') {
      hud.wizardHUD.select((w.selected + w.slots.length + (action === 'prev' ? -1 : 1)) % w.slots.length);
    } else if (session.isDungeon()) {
      if (action === 'interact') {
        if (d.gear.nearby?.beacon || !session.lore.key('KeyE', false)) actions.enterPortal();
      } else if (action === 'roll') d.triggerDash();
      else DungeonCombat.handle(d, action === 'kick' ? 'KeyF' : 'KeyX');
    }
  }, guard.blocked);
  let lx = 0,
    ly = 0,
    eraser = false,
    waterCarry = 0,
    lastPaintAt = 0;
  function readPoint(e: PointerEvent) {
    const cam = session.isDungeon() ? session.dungeon.camera : session.menuCamera,
      b = ui.canvas.getBoundingClientRect();
    const p = cam.screenToWorld(e.clientX, e.clientY, b, session.viewport.x, session.viewport.y);
    session.brush.x = p.x;
    session.brush.y = p.y;
  }
  function paint(e: PointerEvent, first: boolean) {
    readPoint(e);
    creditInteraction(session.sim.world, session.brush.x, session.brush.y);
    session.brush.hover = e.pointerType !== 'touch';
    if (session.isDungeon() && hud.hub.drawerOpen) {
      if (!eraser && hud.hub.tool === 'enemy') {
        if (first)
          session.sandboxTools.spawnEnemy(hud.hub.enemy, session.brush.x, session.brush.y, hud.hub.elite);
      } else
        session.sandboxTools.paintLine(
          eraser ? AIR : hud.hub.material,
          first ? session.brush.x : lx,
          first ? session.brush.y : ly,
          session.brush.x,
          session.brush.y,
          hud.hub.radius,
        );
      hud.hub.setSandboxed(session.dungeon.run.isSandboxed);
      lx = session.brush.x;
      ly = session.brush.y;
      session.overlayDirty = true;
      return;
    }
    if (session.isPuzzle()) {
      if (session.demo.active) return;
      if (eraser) {
        if (e.pointerType === 'touch') session.puzzle.erasePlaced(session.brush.x, session.brush.y,
          hud.puzzleHUD.brushRadius);
        return;
      }
      const r = hud.puzzleHUD.brushRadius;
      if (first)
        session.puzzle.toolLine(
          hud.puzzleHUD.selected,
          session.brush.x,
          session.brush.y,
          session.brush.x,
          session.brush.y,
          r,
        );
      else if (hud.puzzleHUD.isLiquid())
        session.puzzle.toolLine(
          hud.puzzleHUD.selected,
          lx,
          ly,
          session.brush.x,
          session.brush.y,
          r,
        );
      lx = session.brush.x;
      ly = session.brush.y;
      session.overlayDirty = true;
      return;
    }
    const m = eraser ? AIR : ui.material,
      r = ui.radius.valueAsNumber;
    if (first) {
      session.sim.brush(session.brush.x, session.brush.y, r, m);
      waterCarry = 0;
    } else if (m === WATER) {
      const dx = Math.abs(session.brush.x - lx),
        dy = Math.abs(session.brush.y - ly);
      const quick =
        dx > dy * 1.5 &&
        dx >= 3 &&
        (dx > Math.max(r * 2, 10) || dx / Math.max(1, e.timeStamp - lastPaintAt) > 0.45);
      waterCarry = session.sim.waterTrail(
        lx,
        ly,
        session.brush.x,
        session.brush.y,
        r,
        waterCarry,
        quick,
      );
    } else session.sim.line(lx, ly, session.brush.x, session.brush.y, r, m);
    lx = session.brush.x;
    ly = session.brush.y;
    lastPaintAt = e.timeStamp;
    session.overlayDirty = true;
  }
  ui.canvas.onpointerdown = (e) => {
    if (
      session.qaOpen ||
      session.benchmarkActive ||
      session.isMenu() ||
      session.pausedByMenu ||
      (session.isDungeon() && session.dungeon.run.state !== 'playing') ||
      session.brush.pointer !== -1 ||
      (e.button !== 0 && e.button !== 2)
    )
      return;
    // Even when touch UI was explicitly hidden, brushing a screen edge is not a cast.
    if (spellMode() && (e.button !== 0 || e.pointerType === 'touch')) return;
    const eraseStroke = e.button === 2 || (e.pointerType === 'touch' && touch.erasing());
    if (!eraseStroke && e.button === 0 && captureProbe) {
      readPoint(e);
      if (captureProbe(session.brush.x, session.brush.y)) {
        e.preventDefault();
        session.overlayDirty = true;
        return;
      }
    }
    e.preventDefault();
    session.brush.pointer = e.pointerId;
    eraser = eraseStroke;
    ui.canvas.setPointerCapture(session.brush.pointer);
    if (spellMode()) {
      readPoint(e);
      session.brush.hover = true;
      session.wizard.aimX = session.brush.x;
      session.wizard.aimY = session.brush.y;
      session.wizard.casting = session.wizard.fireTap = true;
      if (session.paused) actions.toggle();
    } else paint(e, true);
  };
  ui.canvas.onpointermove = (e) => {
    if (spellMode()) {
      readPoint(e);
      session.brush.hover = e.pointerType !== 'touch' || session.brush.pointer === e.pointerId;
      session.wizard.aimX = session.brush.x;
      session.wizard.aimY = session.brush.y;
    } else if (session.brush.pointer === e.pointerId) paint(e, false);
    else if (session.brush.pointer === -1 && e.pointerType !== 'touch') {
      readPoint(e);
      session.brush.hover = true;
      session.overlayDirty = true;
    }
  };
  function end(e: PointerEvent) {
    if (session.brush.pointer !== e.pointerId) return;
    session.brush.pointer = -1;
    session.brush.hover = false;
    session.overlayDirty = true;
    session.wizard.casting = pad.casting || bindings.down('cast');
  }
  ui.canvas.onpointerup = end;
  ui.canvas.onpointercancel = end;
  ui.canvas.onlostpointercapture = end;
  ui.canvas.onpointerleave = () => {
    if (session.brush.pointer === -1) {
      session.brush.hover = false;
      session.overlayDirty = true;
    }
  };
  ui.canvas.oncontextmenu = (e) => e.preventDefault();
  function stopInput() {
    bindings.clear();
    pad.clear(session.wizard, false);
    touch.reset();
    if (session.brush.pointer >= 0 && ui.canvas.hasPointerCapture(session.brush.pointer))
      ui.canvas.releasePointerCapture(session.brush.pointer);
    session.brush.pointer = -1;
    session.brush.hover = false;
    session.wizard.stop();
  }
  function movement(code: string) {
    if (code === 'KeyA' || code === 'ArrowLeft') return 'left';
    if (code === 'KeyD' || code === 'ArrowRight') return 'right';
    if (code === 'KeyW' || code === 'ArrowUp' || code === 'Space') return 'thrust';
    return null;
  }
  function stepOnce() {
    if (!session.paused || session.isMenu() || session.pausedByMenu || session.benchmarkActive) return;
    if (session.isDungeon() && session.dungeon.run.state !== 'playing') return;
    const puzzle = session.isPuzzle();
    if (puzzle && session.puzzle.status !== 'planning') return;
    if (puzzle) actions.togglePuzzle();
    actions.tick();
    if (puzzle && String(session.puzzle.status) === 'running') actions.togglePuzzle();
    audio.flushAudio(performance.now(), true);
  }
  bindTimeControls(session, stepOnce, actions.toggle);
  ui.step.onclick = stepOnce;
  window.addEventListener('keydown', (e) => {
    if (session.qaOpen || session.benchmarkActive || hud.riggingBench.visible) return;
    const editing =
      e.target instanceof HTMLElement &&
      (e.target.isContentEditable || ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName));
    const playing = session.isWizard() && !session.pausedByMenu && !session.pendingStarter &&
      (!session.isDungeon() || session.dungeon.run.state === 'playing');
    const code = playing ? bindings.resolve(e.code) : e.code;
    const interactLoot = playing && session.isDungeon() && code === 'KeyE' && session.dungeon.gear.nearby?.beacon;
    if (!editing && !e.ctrlKey && !e.metaKey && !e.altKey && !interactLoot && session.lore.key(code, e.repeat)) {
      e.preventDefault();return;
    }
    if (e.code === 'KeyR' && !editing && !e.ctrlKey && !e.metaKey && !e.altKey &&
        session.isDungeon() && session.dungeon.run.state === 'dead') {
      e.preventDefault();
      if (!e.repeat) {
        const seed = e.shiftKey ? session.dungeon.run.seed : 'RUN-' + Math.random().toString(36).slice(2, 10);
        actions.startRoguelike(seed, session.runOptions);
      }
      return;
    }
    if (e.code === 'KeyM' && !editing && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      if (!e.repeat) {
        audio.sound.mixer.setMuted(!audio.sound.mixer.muted);
        audio.showAudio();
      }
      return;
    }
    if (e.code === 'F2') {
      e.preventDefault();
      if (!e.repeat) cycleScienceView();
      return;
    }
    if (e.code === 'F1') {
      e.preventDefault();
      if (!e.repeat) actions.toggleDebugBar();
      return;
    }
    if (e.code === 'Escape') {
      e.preventDefault();
      if (e.repeat) return;
      if (session.pausedByMenu) actions.resumeGame();
      else if (hud.hub.drawerOpen) {
        hud.hub.setDrawer(false);
        stopInput();
        session.overlayDirty = true;
      } else actions.showPauseMenu();
      return;
    }
    if (
      e.code === 'Tab' &&
      (session.debugBar || hud.hub.drawerOpen) &&
      !e.shiftKey &&
      session.isDungeon() &&
      !session.pausedByMenu &&
      session.dungeon.run.state === 'playing'
    ) {
      // Preserve keyboard navigation inside the open drawer; outside, Tab is a game action.
      if (!(e.target instanceof Element && e.target.closest('#hubDrawer'))) {
        e.preventDefault();
        if (!e.repeat) {
          stopInput();
          hud.hub.setDrawer(!hud.hub.drawerOpen);
          session.overlayDirty = true;
        }
        return;
      }
    }
    if (session.isMenu() || session.pausedByMenu || session.benchmarkActive) return;
    const cameraKey = showsTimeControls(session) ? cameraShortcut(e.code, e.repeat) : undefined;
    if (cameraKey && !e.ctrlKey && !e.altKey && !e.metaKey &&
        (!editing || (e.target instanceof Element && e.target.id === 'timeScale'))) {
      e.preventDefault();
      if (cameraKey === 'slower' || cameraKey === 'faster')
        session.setTimeScale(adjacentTimeScale(session.timeScale, cameraKey === 'slower' ? -1 : 1));
      else if (cameraKey === 'step') stepOnce();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey || editing) return;
    if (playing && session.isDungeon() && !session.paused && e.code === 'KeyR') {
      return e.preventDefault(), !e.repeat ? void hud.rigging.cycle() : undefined;
    }
    if (session.isPuzzle()) {
      if (e.repeat) return;
      if (e.code === 'KeyR') {
        e.preventDefault();
        actions.resetPuzzle();
        return;
      }
      if (
        e.code === 'Space' &&
        !(e.target instanceof HTMLButtonElement && e.target.matches(':focus-visible'))
      ) {
        e.preventDefault();
        actions.togglePuzzle();
        return;
      }
      return;
    }
    if (session.isWizard()) {
      if (session.isDungeon() && !hud.hub.drawerOpen && !session.paused && !e.repeat &&
        DungeonCombat.handle(session.dungeon, code)) {
        e.preventDefault();
        return;
      }
      if (session.isDungeon() && ['ShiftLeft', 'ShiftRight'].includes(code) && !e.repeat) {
        e.preventDefault();
        if (!hud.hub.drawerOpen) {
          if (session.paused) actions.toggle();
          session.dungeon.triggerDash();
        }
        return;
      }
      if (session.isDungeon() && ['KeyE', 'KeyS', 'ArrowDown'].includes(code)) {
        const d = session.dungeon;
        if (d.overExit || d.chestNearby >= 0 || d.nearContract || (code === 'KeyE' &&
            (d.gear.nearby || VaultScene.nearby(d) || nearbyStation(d) || supportsBossInteraction(d) ||
              d.biomeContraptions?.nearPressure(d.wizard.player.x + 3, d.wizard.player.y + 6)))) {
          e.preventDefault();
          if (!e.repeat) actions.enterPortal();
        }
        return;
      }
      if (session.isDungeon() && session.dungeon.run.state !== 'playing') {
        if (!e.repeat && e.key >= '1' && e.key <= '4') hud.wizardHUD.select(Number(e.key) - 1);
        return;
      }
      const move = movement(code);
      if (
        move &&
        !(
          code === 'Space' &&
          e.target instanceof HTMLButtonElement &&
          e.target.matches(':focus-visible')
        )
      ) {
        e.preventDefault();
        if (e.repeat) return;
        bindings.press(e.code, move);
        session.wizard.input[move] = true;
        if (session.paused) actions.toggle();
        return;
      }
      if (e.repeat) return;
      if (code === 'KeyC' && playing && !session.wizard.paint && !hud.hub.drawerOpen) {
        e.preventDefault();
        if (guard.blocked()) return;
        bindings.press(e.code, 'cast');
        session.wizard.casting = session.wizard.fireTap = true;
        if (session.paused) actions.toggle();
        return;
      }
      if (e.code === 'KeyR') {
        actions.loadLab();
        if (session.paused) actions.toggle();
        return;
      }
      if (e.code === 'KeyP' && !session.isDungeon()) {
        hud.wizardHUD.setPaint(!session.wizard.paint);
        return;
      }
      if (e.key >= '1' && e.key <= '4') {
        hud.wizardHUD.select(Number(e.key) - 1);
        return;
      }
    }
    if (e.repeat) return;
    if (e.code === 'Space') {
      if (e.target instanceof HTMLButtonElement) return;
      e.preventDefault();
      actions.toggle();
    } else if (e.key >= '1' && e.key <= '5') ui.select(Number(e.key) - 1);
  });
  window.addEventListener('keyup', (e) => {
    const held = bindings.release(e.code);
    if (held === 'cast') session.wizard.casting = pad.casting || session.brush.pointer >= 0;
    else if (held) session.wizard.input[held] = held === 'thrust' && pad.thrust;
  });
  window.addEventListener('blur', stopInput);
  window.addEventListener('gamepaddisconnected', e =>
    pad.clear(session.wizard,session.brush.pointer>=0,e.gamepad.index));
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopInput(); });
  function frame() {
    touch.frame();
    const enabled = !session.qaOpen && !session.benchmarkActive && !session.isMenu() && !session.pendingStarter &&
      !document.hidden && document.hasFocus() && !document.querySelector('dialog[open]');
    const play = enabled && !session.paused && session.isWizard() && !session.wizard.paint &&
      (!session.isDungeon() || (session.dungeon.run.state === 'playing' && !hud.hub.drawerOpen));
    pad.poll(session.wizard, session.brush.pointer >= 0, play, enabled && session.pausedByMenu);
  }
  return { stopInput, frame };
}
