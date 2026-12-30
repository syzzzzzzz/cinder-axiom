import { nearestChain } from '../gameplay/events/MultiActChainRuntime';
import { nearestEvent } from '../gameplay/events/RandomEventSolvers';
import { faradayTarget } from '../gameplay/DungeonBossHost';
import { DungeonCombat } from '../gameplay/DungeonCombat';
import { nearbyStation } from '../gameplay/DungeonRigging';
import { VaultScene } from '../gameplay/DungeonVaultPlacement';
import { CombatChord } from '../input/CombatChord';
import type { GamepadControls } from '../input/GamepadControls';
import type { KeyBindings } from '../input/KeyBindings';
import type { GameHud } from './GameHud';
import type { GameSession } from './GameSession';
import type { RuntimeActions } from './RuntimeActions';

export function createWizardInputRoutes(
  session: GameSession,
  hud: GameHud,
  actions: Pick<RuntimeActions, 'toggle' | 'enterPortal'>,
  bindings: KeyBindings,
  pad: GamepadControls,
  spellMode: () => boolean,
  blocked: () => boolean,
) {
  const combatChord = new CombatChord();
  function movement(code: string) {
    if (code === 'KeyA' || code === 'ArrowLeft') return 'left';
    if (code === 'KeyD' || code === 'ArrowRight') return 'right';
    if (code === 'KeyW' || code === 'ArrowUp' || code === 'Space') return 'thrust';
    return null;
  }
  function wizardPlaying() {
    return session.isWizard() && !session.pausedByMenu && !session.pendingStarter &&
      (!session.isDungeon() || session.dungeon.run.state === 'playing');
  }
  function routeWizard(code: string, token: string, down: boolean) {
    if (!down) {
      const held = bindings.release(token);
      if (held === 'cast') session.wizard.casting = pad.casting || session.brush.pointer >= 0;
      else if (held && held !== 'roll') session.wizard.input[held] = held === 'thrust' && pad.thrust;
      return;
    }
    if (session.qaOpen || session.benchmarkActive || !wizardPlaying() || hud.riggingBench.visible ||
        document.querySelector('dialog[open]')) return;
    const loot = session.isDungeon() && code === 'KeyE' && session.dungeon.gear.nearby?.beacon;
    const socket = session.isDungeon() && code === 'KeyE' && faradayTarget(session.dungeon);
    if (!loot && !socket && session.lore.key(code, false)) return;
    if (session.isDungeon() && !hud.hub.drawerOpen && !session.paused) {
      if (code === 'KeyF') {
        const now = performance.now();
        combatChord.pressKick(now);
        resolveCombat(now);
        return;
      }
      if (DungeonCombat.handle(session.dungeon, code)) return;
    }
    if (session.isDungeon() && (code === 'ShiftLeft' || code === 'ShiftRight')) {
      if (!hud.hub.drawerOpen) {
        if (session.paused) actions.toggle();
        bindings.press(token, 'roll');
        session.dungeon.triggerDash();
        resolveCombat();
      }
      return;
    }
    if (session.isDungeon() && (code === 'KeyE' || code === 'KeyS' || code === 'ArrowDown')) {
      const d = session.dungeon;
      // An airborne down gesture belongs to movement even inside a chest or exit radius.
      const interact = code === 'KeyE' || d.wizard.player.grounded;
      if ((interact && (d.overExit || d.chestNearby >= 0 || d.nearContract)) || (code === 'KeyE' &&
          (nearestChain(d) || nearestEvent(d) ||
           d.gear.nearby || VaultScene.nearby(d) || nearbyStation(d) || socket ||
            d.biomeContraptions?.nearPressure(d.wizard.player.x + 3, d.wizard.player.y + 6)))) {
        actions.enterPortal();
        return;
      }
      if (code !== 'KeyE') {
        bindings.press(token, 'dive');
        d.wizard.input.dive = true;
      }
      resolveCombat();
      return;
    }
    const move = movement(code);
    if (move) {
      bindings.press(token, move);
      session.wizard.input[move] = true;
      if (move === 'thrust') session.wizard.input.thrustTap = true;
      if (session.paused) actions.toggle();
    } else if (code === 'KeyC' && spellMode() && !blocked()) {
      bindings.press(token, 'cast');
      session.wizard.casting = session.wizard.fireTap = true;
      if (session.paused) actions.toggle();
    }
  }
  function resolveCombat(now = performance.now()) {
    if (!wizardPlaying() || !session.isDungeon() || session.paused || hud.hub.drawerOpen) {
      combatChord.clear();
      return;
    }
    const player = session.wizard.player;
    const dash = player.rolling || bindings.down('roll');
    const action = combatChord.resolve(now, !player.grounded, bindings.down('dive'), dash);
    if (action && !DungeonCombat.handle(session.dungeon, action) && action === 'DashKick' && !player.rolling) {
      // A held modifier can outlast the roll. A dash on cooldown still permits an ordinary kick.
      DungeonCombat.handle(session.dungeon, 'KeyF');
    }
  }
  return { playing: wizardPlaying, route: routeWizard, resolveCombat, clear: () => combatChord.clear() };
}
