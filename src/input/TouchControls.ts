import { markTouchGlyph } from '../ui/TouchGlyphs';
import { DungeonCombat } from '../gameplay/DungeonCombat';
import { isMiningWand } from '../gameplay/WandSafety';
import { updateWandWarning } from '../ui/WandWarning';
import type { GameHud } from '../game/GameHud';
import type { GameSession } from '../game/GameSession';
import type { RuntimeActions } from '../game/RuntimeActions';
import { KEY_NAMES, touchLayout, type KeyId } from './TouchLayout';
import { mountTouchLayout } from '../ui/TouchLayoutEditor';
import { mountCanvasGestures } from './TouchCanvas';
import { guidedAngle, nearInteraction, touchFlask } from './TouchActions';
import { DUNGEON_CAST_DRAG_PX, DUNGEON_CAST_HOLD_MS, TouchState, type Role } from './TouchState';
import { bindMobileDismiss, closeLabFactors } from '../ui/MobileDismiss';

const wandKeys = ['wand1', 'wand2', 'wand3', 'wand4'] as const;
const heldKeys: readonly Role[] = ['stick', 'cast', 'jump', 'flask'];
type Actions = Pick<RuntimeActions, 'enterPortal' | 'toggle' | 'showPauseMenu'>;
export function mountTouchControls(s: GameSession, hud: GameHud, actions: Actions, canvas: HTMLCanvasElement,
  resize: (w: number, h: number) => void) {
  const root = document.createElement('div');
  root.id = 'touch-controls'; root.dataset.mode = 'off';
  const keys = {} as Record<KeyId, HTMLButtonElement>;
  for (const id of Object.keys(KEY_NAMES) as KeyId[]) {
    const b = document.createElement('button');
    b.type = 'button'; b.dataset.touchId = id; b.textContent = KEY_NAMES[id];
    b.setAttribute('aria-label', KEY_NAMES[id]);
    markTouchGlyph(b, id);
    root.append(b); keys[id] = b;
  }
  keys.cast.setAttribute('aria-label', '拖动瞄准施法，或长按连发');
  keys.jump.setAttribute('aria-label', '轻按跳跃，长按悬浮');
  keys.drawer.setAttribute('aria-controls', 'touch-tool-drawer');
  const thumb = document.createElement('span'), ray = document.createElement('i');
  thumb.className = 'touch-thumb'; keys.stick.append(thumb); ray.id = 'touch-aim-ray'; ray.hidden = true;
  ray.style.cssText = 'position:fixed;height:2px;transform-origin:0 50%;pointer-events:none;' +
    'background:linear-gradient(90deg,#dcdbff,#85e4fc44);box-shadow:0 0 4px #a8bcff;';
  root.append(ray); document.body.append(root);
  const layout = mountTouchLayout(root), state = new TouchState(), flask = touchFlask(s);
  let erase = false, wasJump = false, wasCast = false, lastEnergy = -1, lastZoom = -1;
  let castTimer = 0, liveCast = false;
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
  function sync() {
    const w = s.wizard, p = w.player;
    w.input.touchAxis = state.axis; w.input.dive = state.down;
    const jumping = state.fingers.has('jump'), casting = state.fingers.has('cast') && liveCast;
    if (jumping || wasJump) w.input.thrust = jumping;
    if (casting || wasCast) w.casting = casting;
    wasJump = jumping; wasCast = casting;
    if (state.fingers.has('cast')) {
      w.aimX = p.x + p.width / 2 + Math.cos(state.angle) * 100;
      w.aimY = p.y + p.height / 2 + Math.sin(state.angle) * 100;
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
      ray.style.top = (r.top + (p.y + p.height/2 - v.y) * dy) + 'px';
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
    if (wasCast) s.wizard.fireTap = false;
    s.wizard.input.thrustTap = false;
    state.clear(); clearCanvas(); sync();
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
      } else if (s.isDungeon()) DungeonCombat.handle(s.dungeon, id === 'kick' ? 'KeyF' : 'KeyX');
      else if (id === 'dive') s.wizard.player.triggerDive(s.sim);
      else s.wizard.player.triggerKick(s.sim);
    }
    if (id === 'drawer') setTools(!document.body.classList.contains('touch-tools-open'));
    if (id === 'erase') {
      if (!erase) { armBrush(); closeLabFactors(); setTools(false); }
      setErase(!erase);
    } else if (id !== 'drawer' && erase) setErase(false);
    if (id.startsWith('wand')) hud.wizardHUD.select(Number(id.slice(-1))-1);
  }
  function down(e: PointerEvent) {
    const m = mode();
    if (s.qaOpen || m === 'off' || e.button !== 0) return;
    const btn = e.target instanceof Element ? e.target.closest<HTMLButtonElement>('[data-touch-id]') : null;
    const config = touchLayout.get();
    const background = e.target instanceof Element &&
      !e.target.closest('button, input, select, textarea, a, summary, [role="dialog"], [role="slider"]');
    const floating = !btn && m === 'play' && background && e.pointerType === 'touch' &&
      config.floating && e.clientX < window.innerWidth / 2;
    if ((!btn || !root.contains(btn)) && !floating) return;
    const id = floating ? 'stick' : btn!.dataset.touchId as KeyId;
    e.preventDefault(); e.stopImmediatePropagation();
    if (id !== 'stick' && id !== 'jump' && id !== 'cast' && id !== 'flask') { action(id); return; }
    const r = keys[id].getBoundingClientRect(), rel = root.getBoundingClientRect();
    const x = id === 'stick' && !config.floating ? r.left + r.width/2 : e.clientX;
    const y = id === 'stick' && !config.floating ? r.top + r.height/2 : e.clientY;
    if (!state.start(id, e.pointerId, x, y)) return;
    (btn ?? canvas).setPointerCapture(e.pointerId);
    if (id === 'stick' && config.floating) {
      keys.stick.style.left = (x-rel.left) + 'px'; keys.stick.style.top = (y-rel.top) + 'px';
    }
    if (id === 'cast') {
      state.angle = guidedAngle(s, config.assist);
      // Mining starts its own hold at contact: a drag may aim but cannot skip or double the warm-up.
      const w = s.wizard.wands;
      liveCast = isMiningWand(w.slots[w.selected]);
      if (!liveCast) castTimer = window.setTimeout(() => {
        if (state.fingers.get('cast')?.id === e.pointerId && mode() === 'play') {
          liveCast = true; sync();
        }
      }, s.isDungeon() ? DUNGEON_CAST_HOLD_MS : 125);
    }
    if (id !== 'flask' && s.paused) actions.toggle();
    if (id === 'jump') s.wizard.input.thrustTap = true;
    move(e); sync();
  }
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
      if (e.type === 'pointerup' && !liveCast && mode() === 'play' && !s.isDungeon()) s.wizard.fireTap = true;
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
    if (m === 'off') return;
    const w = s.wizard;
    if (state.fingers.size) sync();
    hide(keys.sandbox, !s.isWizard());
    hide(keys.drawer, s.isDungeon());
    const label = m === 'tools' ? '返回' : s.training ? '画笔' : '沙盒';
    if (keys.sandbox.textContent !== label) {
      keys.sandbox.textContent = label;
      keys.sandbox.setAttribute('aria-label', label);
    }
    hide(keys.interact, !nearInteraction(s)); hide(keys.flask, !s.isDungeon());
    hide(keys.inspect, m !== 'play');
    if (m === 'play' && s.isDungeon()) {
      const label = flask.label();
      if (keys.flask.textContent !== label) keys.flask.textContent = label;
    }
    const { slots, selected } = w.wands;
    for (let i = 0; i < wandKeys.length; i++) {
      const key = keys[wandKeys[i]], pressed = String(i === selected);
      hide(key, !slots[i] && !s.isDungeon());
      if (key.getAttribute('aria-pressed') !== pressed) key.setAttribute('aria-pressed', pressed);
      updateWandWarning(key, slots[i], i, true);
    }
    const mining = String(isMiningWand(slots[selected]));
    if (root.dataset.mining !== mining) {
      data('mining', mining);
      keys.cast.setAttribute('aria-label', mining === 'true' ? '按住 0.2 秒开掘，拖动瞄准' : '拖动瞄准施法，或长按连发');
    }
    const energy = Math.round(100 * w.player.stamina / Math.max(1, w.player.staminaMax));
    if (energy !== lastEnergy) { lastEnergy = energy; keys.jump.style.setProperty('--energy', String(energy/100)); }
    const zoom = s.sim.world.width / s.viewport.width;
    if (lastZoom !== zoom) { lastZoom = zoom; data('zoom',String(zoom)); }
  }
  return { reset, frame, cancelCast, erasing: () => mode() === 'tools' && erase };
}
