import { DungeonCombat } from '../gameplay/DungeonCombat';
import type { GameHud } from '../game/GameHud';
import type { GameSession } from '../game/GameSession';
import type { RuntimeActions } from '../game/RuntimeActions';
import { KEY_NAMES, touchLayout, type KeyId } from './TouchLayout';
import { mountTouchLayout } from '../ui/TouchLayoutEditor';
import { mountCanvasGestures } from './TouchCanvas';
import { guidedAngle, nearInteraction, touchFlask } from './TouchActions';
import { TouchState, type Role } from './TouchState';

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
    root.append(b); keys[id] = b;
  }
  keys.drawer.setAttribute('aria-controls', 'touch-tool-drawer');
  const thumb = document.createElement('span'), ray = document.createElement('i');
  thumb.className = 'touch-thumb'; keys.stick.append(thumb); ray.id = 'touch-aim-ray'; ray.hidden = true;
  ray.style.cssText = 'position:fixed;height:2px;transform-origin:0 50%;pointer-events:none;' +
    'background:linear-gradient(90deg,#dcdbff,#85e4fc44);box-shadow:0 0 4px #a8bcff;';
  root.append(ray); document.body.append(root);
  const layout = mountTouchLayout(root), state = new TouchState(), flask = touchFlask(s);
  let erase = false, wasJump = false, wasCast = false, lastEnergy = -1, lastWand = -1, lastZoom = -1;
  let lastSlots = s.wizard.wands.slots, castTimer = 0, liveCast = false;
  const data = (key: string, value: string) => { if (root.dataset[key] !== value) root.dataset[key] = value; };
  const hide = (b: HTMLElement, hidden: boolean) => { if (b.hidden !== hidden) b.hidden = hidden; };
  function mode() {
    if (!layout.enabled() || layout.editing() || s.isMenu() || s.pausedByMenu || s.benchmarkActive ||
      s.pendingStarter || (s.isDungeon() && s.dungeon.run.state !== 'playing') ||
      document.querySelector('dialog[open]'))
      return 'off';
    return s.isWizard() && !s.wizard.paint && !(s.isDungeon() && hud.hub.drawerOpen) ? 'play' : 'tools';
  }
  const clearCanvas = mountCanvasGestures(canvas, s, () => mode() === 'tools' && s.mode === 'SANDBOX' && !s.training,
    resize);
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
    data('move', String(state.axis)); data('thrust', String(jumping));
    data('casting', String(casting));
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
  function reset() {
    clearTimeout(castTimer); liveCast = false;
    if (wasCast) s.wizard.fireTap = false;
    state.clear(); clearCanvas(); sync();
    keys.stick.style.removeProperty('left'); keys.stick.style.removeProperty('top');
    keys.stick.style.setProperty('--dx', '0px'); keys.stick.style.setProperty('--dy', '0px');
  }
  function action(id: KeyId) {
    if (id === 'interact' && nearInteraction(s) && !s.lore.key('KeyE', false)) actions.enterPortal();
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
    if (id === 'drawer') {
      keys.drawer.setAttribute('aria-expanded', String(document.body.classList.toggle('touch-tools-open')));
    }
    if (id === 'erase') {
      erase = !erase; keys.erase.setAttribute('aria-pressed', String(erase));
    }
    if (id === 'wand1' || id === 'wand2' || id === 'wand3') hud.wizardHUD.select(Number(id.slice(-1))-1);
  }
  function down(e: PointerEvent) {
    const m = mode();
    if (m === 'off' || e.button !== 0) return;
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
      state.angle = guidedAngle(s, config.assist); liveCast = false;
      castTimer = window.setTimeout(() => {
        if (state.fingers.get('cast')?.id === e.pointerId && mode() === 'play') {
          liveCast = true; sync();
        }
      }, 125);
    }
    if (id !== 'flask' && s.paused) actions.toggle();
    move(e); sync();
  }
  function move(e: PointerEvent) {
    const role = state.role(e.pointerId);
    if (!role) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const config = touchLayout.get(), f = state.fingers.get(role)!;
    state.move(e.pointerId, e.clientX, e.clientY, config.radius, config.deadzone);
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
    if (role === 'cast') {
      clearTimeout(castTimer);
      if (e.type !== 'pointerup') s.wizard.fireTap = false;
      if (e.type === 'pointerup' && !liveCast && mode() === 'play') s.wizard.fireTap = true;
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
    if (!s.isMenu() && !s.pausedByMenu) actions.showPauseMenu();
  });
  function frame() {
    const m = mode();
    if (m !== root.dataset.mode) {
      reset(); root.dataset.mode = m;
      if (m !== 'tools') document.body.classList.remove('touch-tools-open');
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
    hide(keys.wand3, w.wands.slots.length < 3); hide(keys.inspect, m !== 'play');
    if (m === 'play' && s.isDungeon()) {
      const label = flask.label();
      if (keys.flask.textContent !== label) keys.flask.textContent = label;
    }
    if (lastSlots !== w.wands.slots || lastWand !== w.wands.selected) {
      lastSlots = w.wands.slots; lastWand = w.wands.selected;
      for (const [i,id] of (['wand1','wand2','wand3'] as const).entries()) {
        keys[id].setAttribute('aria-pressed', String(i === lastWand));
        if (lastSlots[i]) keys[id].textContent = (i+1) + '·' + lastSlots[i].name.slice(0,3);
      }
    }
    const energy = Math.round(100 * w.player.stamina / Math.max(1, w.player.staminaMax));
    if (energy !== lastEnergy) { lastEnergy = energy; keys.jump.style.setProperty('--energy', String(energy/100)); }
    const zoom = s.sim.world.width / s.viewport.width;
    if (lastZoom !== zoom) { lastZoom = zoom; data('zoom',String(zoom)); }
  }
  return { reset, frame, erasing: () => mode() === 'tools' && erase };
}
