import { collectShownLoot } from './MobileLootAction';
import { CombatChord } from './CombatChord';
import { readyRig } from '../gameplay/ModularWeapons';
import { mobileDungeonAction, nearbyMobileMedium, useFaradayAction, type FieldAction } from './MobileDungeonAction';
import { markTouchGlyph } from '../ui/TouchGlyphs';
import { DungeonCombat } from '../gameplay/DungeonCombat';
import { isMiningWand } from '../gameplay/WandSafety';
import { updateWandWarning } from '../ui/WandWarning';
import type { GameHud } from '../game/GameHud';
import type { GameSession } from '../game/GameSession';
import type { RuntimeActions } from '../game/RuntimeActions';
import { inMoveZone, KEY_NAMES, landscapeStick, touchLayout, type KeyId } from './TouchLayout';
import { t } from '../i18n/messages';
import { mountTouchLayout } from '../ui/TouchLayoutEditor';
import { mountCanvasGestures } from './TouchCanvas';
import { guidedAngle, nearInteraction, touchFlask } from './TouchActions';
import { DUNGEON_CAST_DRAG_PX, DUNGEON_CAST_HOLD_MS, TouchState, type Role } from './TouchState';
import { bindMobileDismiss, closeLabFactors } from '../ui/MobileDismiss';

const wandKeys = ['wand1', 'wand2', 'wand3', 'wand4'] as const;
const heldKeys: readonly Role[] = ['stick', 'cast', 'jump', 'flask', 'dash', 'kick', 'interact'];
type Actions = Pick<RuntimeActions, 'enterPortal' | 'toggle' | 'showPauseMenu' | 'resumeGame' | 'stopInput'>;
export function mountTouchControls(s: GameSession, hud: GameHud, actions: Actions, canvas: HTMLCanvasElement,
  resize: (w: number, h: number) => void) {
  const root = document.createElement('div');
  const fieldHint = document.createElement('span');
  fieldHint.id = 'mobileFieldHint'; fieldHint.hidden = true;
  fieldHint.setAttribute('aria-hidden', 'true');
  document.body.append(fieldHint);
  const landscape = matchMedia('(orientation: landscape)');
  const compact = () => s.isDungeon() && landscape.matches;
  const pauseTools = document.querySelector<HTMLDetailsElement>('#pauseFieldTools')!;
  document.getElementById('pauseView')!.onclick = () => {
    actions.resumeGame();
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'F2', key: 'F2' }));
    actions.stopInput();
  };
  document.getElementById('pauseSandbox')!.onclick = () => {
    actions.resumeGame(); hud.hub.setDrawer(true); actions.stopInput();
  };
  root.id = 'touch-controls'; root.dataset.mode = 'off';
  const keys = {} as Record<KeyId, HTMLButtonElement>;
  for (const id of Object.keys(KEY_NAMES) as KeyId[]) {
    const b = document.createElement('button');
    b.type = 'button'; b.dataset.touchId = id; b.textContent = KEY_NAMES[id];
    b.setAttribute('aria-label', KEY_NAMES[id]);
    markTouchGlyph(b, id);
    root.append(b); keys[id] = b;
  }
  const aimHint = t('轻点射击，拖动瞄准，长按连发');
  keys.cast.setAttribute('aria-label', aimHint);
  keys.jump.setAttribute('aria-label', '轻按跳跃，长按悬浮');
  keys.drawer.setAttribute('aria-controls', 'touch-tool-drawer');
  const thumb = document.createElement('span'), ray = document.createElement('i');
  thumb.className = 'touch-thumb'; keys.stick.append(thumb); ray.id = 'touch-aim-ray'; ray.hidden = true;
  ray.style.cssText = 'position:fixed;height:2px;transform-origin:0 50%;pointer-events:none;' +
    'background:linear-gradient(90deg,#dcdbff,#85e4fc44);box-shadow:0 0 4px #a8bcff;';
  root.append(ray); document.body.append(root);
  landscape.addEventListener('change', () => {
    for (const id of wandKeys) delete keys[id].dataset.label;
  });
  const layout = mountTouchLayout(root), state = new TouchState(), flask = touchFlask(s);
  const combat = new CombatChord();
  let erase = false, wasJump = false, wasCast = false, lastEnergy = -1, lastZoom = -1;
  let castTimer = 0, liveCast = false;
  let field: FieldAction | undefined, refill: { x: number; y: number } | undefined, sample = 0;
  function usable(index: number) {
    const slot = s.wizard.wands.slots[index];
    return !!slot && (!slot.rig || readyRig(slot.rig));
  }
  const weaponSlot = (id: KeyId) => {
    const w = s.wizard.wands;
    if (id !== 'wand2' || !compact()) return Number(id.slice(-1)) - 1;
    const later = w.slots.findIndex((_, i) => i > w.selected && i > 0 && usable(i));
    return later >= 0 ? later : w.slots.findIndex((_, i) => i > 0 && usable(i));
  };
  function mobileField() {
    // Dust, fluids and reachability are live; don't sweep a 45px square every rendered frame.
    if (sample++ % 8 === 0) refill = nearbyMobileMedium(s);
    field = mobileDungeonAction(s, refill);
    const p = s.wizard.player, combo = p.rolling || (!p.grounded && state.down);
    const label = combo ? p.rolling ? '扫踢' : '下砸' : field?.label ?? '踢击';
    const combatKey = String(combo || !field);
    if (keys.interact.dataset.combatAction !== combatKey) keys.interact.dataset.combatAction = combatKey;
    if (keys.interact.textContent !== label) {
      keys.interact.textContent = label;
      keys.interact.setAttribute('aria-label', label);
    }
    const kind = combo ? '' : field?.kind ?? '';
    if (keys.interact.dataset.field !== kind) keys.interact.dataset.field = kind;
    const lootId = !combo && field?.kind === 'gear' ? field.id : '';
    if (keys.interact.dataset.lootId !== lootId) keys.interact.dataset.lootId = lootId;
    if (!field || lootId) return hide(fieldHint, true);
    const r = canvas.getBoundingClientRect(), v = s.viewport;
    const x = r.left + (field.x - v.x) * r.width / v.width;
    const y = r.top + (field.y - v.y - 10) * r.height / v.height;
    hide(fieldHint, x < 165 || x > innerWidth - 150 || y < 96 || y > innerHeight - 52);
    if (!fieldHint.hidden) {
      fieldHint.style.left = x + 'px'; fieldHint.style.top = y + 'px';
      if (fieldHint.textContent !== field.label) fieldHint.textContent = field.label;
    }
  }
  const data = (key: string, value: string) => { if (root.dataset[key] !== value) root.dataset[key] = value; };
  const hide = (b: HTMLElement, hidden: boolean) => { if (b.hidden !== hidden) b.hidden = hidden; };
  function mode() {
    if (!layout.enabled() || layout.editing() || s.isMenu() || s.pausedByMenu || s.benchmarkActive ||
      s.pendingStarter || (s.isDungeon() && s.dungeon.run.state !== 'playing') ||
      document.querySelector('dialog[open]'))
      return 'off';
    return s.isWizard() && !s.wizard.paint && !(s.isDungeon() && hud.hub.drawerOpen) ? 'play' : 'tools';
  }
  function setTools(open: boolean) {
    document.body.classList.toggle('touch-tools-open', open);
    keys.drawer.setAttribute('aria-expanded', String(open));
  }
  setTools(false);
  bindMobileDismiss(() => !s.qaOpen && layout.enabled(), () => hud.hub.setDrawer(false), () => setTools(false));
  const clearCanvas = mountCanvasGestures(canvas, s,
    () => !s.qaOpen && mode() === 'tools' && s.mode === 'SANDBOX' && !s.training, resize);
  function stepCombat(now: number) {
    if (!s.isDungeon() || s.pausedByMenu || s.qaOpen) return combat.clear();
    const p = s.wizard.player;
    const strike = combat.resolve(now, !p.grounded, state.down, p.rolling);
    if (!strike) return;
    if (state.axis) p.facing = Math.sign(state.axis);
    DungeonCombat.handle(s.dungeon, strike);
  }
  function sync() {
    const w = s.wizard, p = w.player;
    w.input.touchAxis = state.axis; w.input.dive = state.down;
    const jumping = state.fingers.has('jump'), casting = state.fingers.has('cast') && liveCast;
    if (jumping || wasJump) w.input.thrust = jumping;
    if (casting || wasCast) w.casting = casting;
    wasJump = jumping; wasCast = casting;
    if (state.fingers.has('cast')) {
      w.aimX = p.x + p.width / 2 + Math.cos(state.angle) * 100;
      w.aimY = p.y + 5 + Math.sin(state.angle) * 100;
    }
    for (const role of heldKeys) {
      const key = keys[role], held = String(state.fingers.has(role));
      if (key.dataset.held !== held) key.dataset.held = held;
    }
    data('move', String(state.axis)); data('thrust', String(jumping));
    data('casting', String(casting && w.casting));
    data('angle', String(state.angle));
    hide(ray, !state.aimed || !casting);
    if (!ray.hidden) {
      const r = canvas.getBoundingClientRect(), v = s.viewport, dx = r.width/v.width, dy = r.height/v.height;
      ray.style.left = (r.left + (p.x + p.width/2 - v.x) * dx) + 'px';
      ray.style.top = (r.top + (p.y + 5 - v.y) * dy) + 'px';
      ray.style.width = Math.min(140, r.width*.3) + 'px';
      ray.style.transform = 'rotate(' + Math.atan2(Math.sin(state.angle)*dy, Math.cos(state.angle)*dx) + 'rad)';
    }
  }
  function cancelCast() {
    const finger = state.fingers.get('cast');
    if (!finger) return;
    clearTimeout(castTimer);
    state.end(finger.id);
    liveCast = false;
    if (keys.cast.hasPointerCapture(finger.id)) keys.cast.releasePointerCapture(finger.id);
    sync();
  }
  function reset() {
    clearTimeout(castTimer); liveCast = false;
    for (const [role, f] of state.fingers) {
      if (keys[role].hasPointerCapture(f.id)) keys[role].releasePointerCapture(f.id);
    }
    if (wasCast) s.wizard.fireTap = false;
    s.wizard.input.thrustTap = false;
    combat.clear(); state.clear(); clearCanvas(); sync();
    keys.stick.style.removeProperty('left'); keys.stick.style.removeProperty('top');
    keys.stick.style.setProperty('--dx', '0px'); keys.stick.style.setProperty('--dy', '0px');
  }
  function releaseBrush() {
    clearCanvas();
    if (s.brush.pointer >= 0 && canvas.hasPointerCapture(s.brush.pointer))
      canvas.releasePointerCapture(s.brush.pointer);
    s.brush.pointer = -1;
    s.brush.hover = false;
    s.overlayDirty = true;
  }
  function setErase(on: boolean) {
    if (erase !== on) releaseBrush();
    erase = on;
    keys.erase.setAttribute('aria-pressed', String(on));
    keys.erase.setAttribute('aria-label', on ? '擦除中 · 点击返回画笔' : '橡皮');
    keys.erase.textContent = on ? '擦除中' : KEY_NAMES.erase;
    data('tool', on ? 'erase' : 'paint');
  }
  const stage = canvas.closest('#stage');
  function armBrush() { stage?.dispatchEvent(new Event('lab-brush-armed')); }
  function returnToCanvas() {
    if (mode() === 'tools' && !s.isDungeon()) { closeLabFactors(); setTools(false); }
  }
  function chooseBrush() {
    setErase(false); armBrush(); returnToCanvas();
  }
  setErase(false);
  stage?.addEventListener('brush-material-selected', chooseBrush);
  stage?.addEventListener('lab-probe-armed', returnToCanvas);
  stage?.addEventListener('lab-scope-toggled', returnToCanvas);
  for (const event of ['lab-probe-armed', 'wind-device-armed'])
    stage?.addEventListener(event, () => setErase(false));
  document.addEventListener('click', event => {
    if (event.target instanceof Element &&
      event.target.closest('#hubInks button,#hubEnemies button,#puzzleTools button')) chooseBrush();
  }, true);
  function action(id: KeyId) {
    if (id === 'interact' && compact() && !hud.hub.drawerOpen) {
      const p = s.wizard.player;
      if (p.rolling || !p.grounded && state.down) return action('kick');
      const now = mobileDungeonAction(s, nearbyMobileMedium(s));
      if (field?.kind !== now?.kind || field?.label !== now?.label) return;
      if (now?.kind === 'boss' && field?.kind === 'boss') { useFaradayAction(s, field.socket); return; }
      if (field?.kind === 'gear' && now?.kind === 'gear') {
        if (collectShownLoot(s.dungeon, field, now)) { hud.wizardHUD.sync(); hud.dungeonHUD.update(); }
      } else if (now?.kind === 'bench') hud.openRigging();
      else if (now?.kind === 'fill') hud.rigging.scoop();
      else if (now && (now.label !== '阅读' || !s.lore.key('KeyE', false))) actions.enterPortal();
      else if (!now) action('kick');
      return;
    }
    if (id === 'interact' && !compact() && field?.kind === 'boss') {
      useFaradayAction(s, field.socket); return;
    }
    if (id === 'interact' && nearInteraction(s) &&
        (s.dungeon.gear.nearby?.beacon || !s.lore.key('KeyE', false))) actions.enterPortal();
    if (id === 'pause') actions.showPauseMenu();
    if (id === 'codex') document.querySelector<HTMLButtonElement>('[data-open-compendium]')?.click();
    if (id === 'inspect') document.querySelector<HTMLButtonElement>('[aria-controls="wandInspector"]')?.click();
    if (id === 'sandbox') {
      if (s.isDungeon()) hud.hub.setDrawer(!hud.hub.drawerOpen);
      else if (s.training) hud.wizardHUD.setPaint(!s.wizard.paint);
    }
    if (id === 'dash' || id === 'kick' || id === 'dive') {
      if (s.paused) actions.toggle();
      if (state.axis) s.wizard.player.facing = Math.sign(state.axis);
      if (id === 'dash') {
        if (s.isDungeon()) s.dungeon.triggerDash(); else s.wizard.player.triggerDash();
      } else if (s.isDungeon()) {
        if (id === 'kick') combat.pressKick(performance.now());
        else DungeonCombat.handle(s.dungeon, 'KeyX');
      } else if (id === 'dive') s.wizard.player.triggerDive(s.sim);
      else s.wizard.player.triggerKick(s.sim);
    }
    if (id === 'drawer') setTools(!document.body.classList.contains('touch-tools-open'));
    if (id === 'erase') {
      if (!erase) { armBrush(); closeLabFactors(); setTools(false); }
      setErase(!erase);
    } else if (id !== 'drawer' && erase) setErase(false);
    if (id.startsWith('wand')) {
      const slot = weaponSlot(id);
      if (slot >= 0) hud.wizardHUD.select(slot);
    }
  }
  function beginShot(hold: boolean, touch: boolean) {
    const w = s.wizard.wands;
    if (s.qaOpen || mode() !== 'play' || isMiningWand(w.slots[w.selected])) return;
    state.angle = guidedAngle(s, touch && touchLayout.get().assist);
    // Buffer exactly one ordinary shot, including a hold released between two simulation frames.
    s.wizard.fireTap = true;
    liveCast = hold;
    sync();
  }
  function down(e: PointerEvent) {
    const m = mode();
    if (s.qaOpen || m === 'off' || e.button !== 0) return;
    const btn = e.target instanceof Element ? e.target.closest<HTMLButtonElement>('[data-touch-id]') : null;
    const config = touchLayout.get();
    const background = e.target instanceof Element &&
      !e.target.closest('button, input, select, textarea, a, summary, [role="dialog"], [role="slider"]');
    const rel = root.getBoundingClientRect();
    const inStickZone = compact() ? inMoveZone(e.clientX - rel.left, e.clientY - rel.top, rel.width, rel.height)
      : e.clientX < innerWidth / 2;
    const floating = !btn && m === 'play' && background && e.pointerType === 'touch' &&
      config.floating && inStickZone;
    if ((!btn || !root.contains(btn)) && !floating) return;
    const id = floating ? 'stick' : btn!.dataset.touchId as KeyId;
    e.preventDefault(); e.stopImmediatePropagation();
    if (!heldKeys.includes(id as Role)) { action(id); return; }
    const role = id as Role;
    if (role === 'dash' || role === 'kick' || role === 'interact') {
      if (state.start(role, e.pointerId, e.clientX, e.clientY)) {
        btn?.setPointerCapture(e.pointerId);
        action(id);
        stepCombat(performance.now());
        if (id === 'dash' && compact() && s.wizard.player.rolling) keys.interact.dataset.combatAction = 'true';
      }
      return;
    }
    const r = keys[id].getBoundingClientRect();
    const x = id === 'stick' && !config.floating ? r.left + r.width/2 : e.clientX;
    const y = id === 'stick' && !config.floating ? r.top + r.height/2 : e.clientY;
    if (!state.start(role, e.pointerId, x, y)) return;
    keys[id].setPointerCapture(e.pointerId);
    if (id === 'stick' && config.floating) {
      const press = { x: x - rel.left, y: y - rel.top };
      const pad = compact() ? landscapeStick(rel.width, rel.height, config, press) : press;
      keys.stick.style.left = pad.x + 'px'; keys.stick.style.top = pad.y + 'px';
    }
    if (id === 'cast') {
      state.angle = guidedAngle(s, false);
      // Mining starts its own hold at contact: a drag may aim but cannot skip or double the warm-up.
      const w = s.wizard.wands;
      liveCast = isMiningWand(w.slots[w.selected]);
      if (!liveCast) castTimer = window.setTimeout(() => {
        if (state.fingers.get('cast')?.id === e.pointerId) beginShot(true, e.pointerType === 'touch');
      }, s.isDungeon() ? DUNGEON_CAST_HOLD_MS : 125);
    }
    if (id !== 'flask' && s.paused) actions.toggle();
    if (id === 'jump') s.wizard.input.thrustTap = true;
    move(e); sync();
  }
  const movedCompact = () => root.dataset.compact === 'true';
  function move(e: PointerEvent) {
    const role = state.role(e.pointerId);
    if (!role) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const config = touchLayout.get(), f = state.fingers.get(role)!;
    const aimThreshold = s.isDungeon() ? DUNGEON_CAST_DRAG_PX : 5;
    state.move(e.pointerId, e.clientX, e.clientY, config.radius, config.deadzone, aimThreshold);
    if (role === 'cast' && state.aimed && !liveCast) {
      clearTimeout(castTimer); liveCast = s.wizard.fireTap = true;
    }
    if (role === 'stick') {
      stepCombat(performance.now());
      if (movedCompact()) keys.interact.dataset.combatAction = String(
        !field || s.wizard.player.rolling || !s.wizard.player.grounded && state.down);
      const dx = e.clientX-f.x, dy = e.clientY-f.y, k = Math.min(1, config.radius/Math.max(1, Math.hypot(dx,dy)));
      keys.stick.style.setProperty('--dx', (dx*k*.65) + 'px'); keys.stick.style.setProperty('--dy', (dy*k*.65) + 'px');
    }
    sync();
  }
  function end(e: PointerEvent) {
    const role: Role | undefined = state.role(e.pointerId);
    if (!role) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (role === 'flask' && e.type === 'pointerup' && mode() === 'play') {
      if (state.fingers.get(role)!.y-e.clientY >= 20) flask.throw(); else flask.cycle();
    }
    if (role === 'jump' && e.type !== 'pointerup') s.wizard.input.thrustTap = false;
    if (role === 'cast') {
      clearTimeout(castTimer);
      if (e.type !== 'pointerup') s.wizard.fireTap = false;
      if (e.type === 'pointerup' && !liveCast && !state.aimed) beginShot(false, e.pointerType === 'touch');
      liveCast = false;
    }
    state.end(e.pointerId);
    if (role === 'stick') {
      keys.stick.style.removeProperty('left'); keys.stick.style.removeProperty('top');
      keys.stick.style.setProperty('--dx', '0px'); keys.stick.style.setProperty('--dy', '0px');
    }
    sync();
  }
  window.addEventListener('pointerdown', down, true); window.addEventListener('pointermove', move, true);
  for (const name of ['pointerup','pointercancel','lostpointercapture'] as const)
    window.addEventListener(name,end,true);
  window.addEventListener('blur', reset);
  window.addEventListener('pagehide', reset);
  document.addEventListener('visibilitychange', () => { if (document.hidden) reset(); });
  window.addEventListener('mininoita:native-pause', () => {
    reset(); s.wizard.stop();
    if (s.qaOpen) return;
    if (!s.isMenu() && !s.pausedByMenu) actions.showPauseMenu();
  });
  function frame() {
    const m = mode();
    if (m !== root.dataset.mode) {
      reset(); root.dataset.mode = m;
      if (m !== 'tools') { setTools(false); setErase(false); }
    }
    const condensed = m === 'play' && compact();
    data('compact', String(condensed));
    pauseTools.hidden = !s.isDungeon();
    keys.pause.dataset.glyph = condensed ? 'false' : 'true';
    const pauseLabel = condensed ? '||' : KEY_NAMES.pause;
    if (keys.pause.textContent !== pauseLabel) keys.pause.textContent = pauseLabel;
    if (!condensed) { hide(fieldHint, true); refill = undefined; sample = 0; }
    if (m === 'off') return;
    const w = s.wizard;
    if (state.fingers.size) sync();
    hide(keys.sandbox, condensed || !s.isWizard());
    hide(keys.drawer, s.isDungeon());
    const label = m === 'tools' ? '返回' : s.training ? '画笔' : '沙盒';
    if (keys.sandbox.textContent !== label) {
      keys.sandbox.textContent = label;
      keys.sandbox.setAttribute('aria-label', label);
    }
    hide(keys.interact, !condensed && !nearInteraction(s)); hide(keys.flask, condensed || !s.isDungeon());
    hide(keys.inspect, condensed || m !== 'play');
    hide(keys.codex, condensed); hide(keys.dive, s.isDungeon()); hide(keys.kick, condensed);
    if (m === 'play') stepCombat(performance.now());
    if (condensed) mobileField();
    else {
      delete keys.interact.dataset.combatAction;
      field = s.isDungeon() ? mobileDungeonAction(s) : undefined;
      const label = field?.kind === 'boss' ? field.label : KEY_NAMES.interact;
      if (keys.interact.textContent !== label) {
        keys.interact.textContent = label;
        keys.interact.setAttribute('aria-label', label);
      }
    }
    if (m === 'play' && s.isDungeon() && !condensed) {
      const label = flask.label();
      if (keys.flask.textContent !== label) keys.flask.textContent = label;
    }
    const { slots, selected } = w.wands;
    for (let i = 0; i < wandKeys.length; i++) {
      const key = keys[wandKeys[i]], j = condensed ? weaponSlot(wandKeys[i]) : i;
      const pressed = String(condensed && i === 1 ? selected > 0 : j === selected);
      hide(key, condensed ? i > 1 || !usable(j) : !slots[i] && !s.isDungeon());
      updateWandWarning(key, slots[j], j, true);
      if (condensed && i < 2 && !key.hidden) {
        const shown = i === 1 && selected > 0 ? selected : j;
        const numeral = String(shown + 1);
        if (key.textContent !== numeral) key.textContent = numeral;
      }
      if (key.getAttribute('aria-pressed') !== pressed) key.setAttribute('aria-pressed', pressed);
    }
    const mining = String(isMiningWand(slots[selected]));
    if (root.dataset.mining !== mining) {
      data('mining', mining);
      keys.cast.setAttribute('aria-label', mining === 'true' ? '按住 0.2 秒开掘，拖动瞄准' : aimHint);
    }
    const energy = Math.round(100 * w.player.stamina / Math.max(1, w.player.staminaMax));
    if (energy !== lastEnergy) { lastEnergy = energy; keys.jump.style.setProperty('--energy', String(energy/100)); }
    const zoom = s.sim.world.width / s.viewport.width;
    if (lastZoom !== zoom) { lastZoom = zoom; data('zoom',String(zoom)); }
  }
  return { reset, frame, cancelCast, erasing: () => mode() === 'tools' && erase };
}
