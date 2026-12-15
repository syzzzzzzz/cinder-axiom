// UI time, not simulation time. Suppress the *start* of a gesture; never queue a delayed spell.
export const CAST_GUARD_MS = 200;
export class CastGuard {
  private until = -Infinity;
  protect(now: number) { this.until = Math.max(this.until, now + CAST_GUARD_MS); }
  blocked(now: number) { return now < this.until; }
}

function touchKey(target: Element) {
  return target.closest<HTMLElement>('#touch-controls [data-touch-id]')?.dataset.touchId;
}

function hud(target: Element) {
  // Combat input on a second finger must not cancel an existing cast.
  switch (touchKey(target)) {
    case 'cast': case 'stick': case 'jump': case 'dash': case 'kick': case 'dive': return false;
    case 'interact': {
      if (target.closest('[data-touch-id][data-combat-action=true]')) return false;
      break;
    }
  }
  // Cartridge changes are a part of firing, not a UI modal. All other HUD controls stay protected.
  if (target.closest('#riggingDock [data-rig=reload]')) return false;
  return !!target.closest(
    'button,input,select,textarea,label,summary,a,dialog,[role=dialog],[role=button],[role=slider],' +
    '#playhead,#wandInspector,#dungeonRest,#hubDrawer,#modeHub,#wandConsole,#wizardHUD,#tacticalMapDock',
  );
}

export function mountCastGuard(canvas: HTMLCanvasElement, spellMode: () => boolean, cancel: () => void) {
  const guard = new CastGuard();
  if (document.hasFocus()) guard.protect(performance.now());
  const uiPressed = new Set<number>();
  const protect = () => {
    guard.protect(performance.now());
    cancel();
  };
  const blocked = () => uiPressed.size > 0 || guard.blocked(performance.now()) ||
    document.hidden || !document.hasFocus() || !!document.querySelector('dialog[open]');

  // Register before touch control capture: a blocked finger must never arm a hold timer.
  window.addEventListener('pointerdown', event => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    uiPressed.delete(event.pointerId);
    if (hud(target)) {
      uiPressed.add(event.pointerId);
      protect();
      return; // Let the control handle its own event.
    }
    const mouseCast = target === canvas && event.pointerType !== 'touch' && event.button === 0 && spellMode();
    if ((mouseCast || touchKey(target) === 'cast') && blocked()) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);
  const release = (event: PointerEvent) => {
    if (uiPressed.delete(event.pointerId)) protect();
  };
  window.addEventListener('pointerup', release, true);
  window.addEventListener('pointercancel', release, true);
  window.addEventListener('lostpointercapture', release, true);
  window.addEventListener('click', event => {
    if (event.target instanceof Element && hud(event.target)) protect();
  }, true);

  const refocus = () => { uiPressed.clear(); protect(); };
  for (const event of ['blur', 'focus', 'pagehide', 'mininoita:native-pause', 'mininoita:native-resume'])
    window.addEventListener(event, refocus);
  window.addEventListener('pageshow', event => { if (event.persisted) refocus(); });
  document.addEventListener('visibilitychange', refocus);

  // Includes keyboard/backdrop dismissals, asynchronous generation and programmatic closes.
  // Observe narrow attributes; repeated writes of the same HUD state cannot extend the guard.
  const observer = new MutationObserver(records => {
    for (const { target, attributeName, oldValue } of records) {
      if (!(target instanceof Element) || !attributeName) continue;
      if (attributeName === 'open' && !target.matches('dialog,details')) continue;
      if (target.getAttribute(attributeName) !== oldValue) { protect(); return; }
    }
  });
  const watch = (element: Element, name: string, subtree = false) => observer.observe(element, {
    subtree, attributes: true, attributeOldValue: true, attributeFilter: [name],
  });
  watch(document.body, 'open', true);
  for (const layer of document.querySelectorAll('#dungeonRest,[role=dialog],#hubDrawer,.lore-plaque'))
    watch(layer, 'hidden');
  document.addEventListener('dismiss-inspector', protect, true);
  document.addEventListener('cinder:cast-entry', protect);
  return { blocked };
}
