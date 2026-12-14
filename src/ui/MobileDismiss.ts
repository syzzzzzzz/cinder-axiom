type Surface = { inside(target: Element): boolean; close(): void };

export function dismissOnBackdrop(dialog: HTMLElement, close: () => void) {
  let startedOnBackdrop = false;
  const outside = (event: MouseEvent) => {
    if (event.target !== dialog) return false;
    if (!(dialog instanceof HTMLDialogElement)) return true;
    const bounds = dialog.getBoundingClientRect();
    return event.clientX < bounds.left || event.clientX > bounds.right ||
      event.clientY < bounds.top || event.clientY > bounds.bottom;
  };
  dialog.addEventListener('pointerdown', event => { startedOnBackdrop = outside(event); });
  dialog.addEventListener('pointercancel', () => { startedOnBackdrop = false; });
  dialog.addEventListener('click', event => {
    const started = startedOnBackdrop;
    startedOnBackdrop = false;
    if (!started || !outside(event)) return;
    event.stopPropagation();
    close();
  });
}

export function closeLabFactors() {
  const factors = document.querySelector<HTMLDetailsElement>('#cfPanel[open]');
  if (factors) factors.open = false;
}

function activeSurface(closeDungeonDrawer: () => void, closeTools: () => void): Surface | undefined {
  const pause = document.querySelector('#hubPauseLayer:not([hidden])');
  const open = Array.from((pause ?? document).querySelectorAll(
    'details.mix-control[open], .bc-settings[open], #hubPauseLayer details[open]',
  )).find(element => element.getClientRects().length > 0);
  if (open) return { inside: target => open.contains(target), close: () => open.removeAttribute('open') };
  if (pause) return;

  const inspect = document.querySelector<HTMLElement>('#wandInspector[data-pinned=true]:not([hidden])');
  if (inspect) {
    return {
      inside: target => inspect.contains(target) || !!target.closest('[data-touch-id=inspect]'),
      close: () => inspect.dispatchEvent(new Event('dismiss-inspector')),
    };
  }
  if (document.body.classList.contains('touch-tools-open')) {
    return {
      inside: target => !!target.closest('#touch-tool-drawer,[data-touch-id=drawer]'),
      close: closeTools,
    };
  }
  if (document.querySelector('#hubDrawer:not([hidden])')) {
    return {
      inside: target => !!target.closest('#hubDrawer,#world,[data-touch-id=sandbox]'),
      close: closeDungeonDrawer,
    };
  }
  // A live scope is instrumentation, not a backdrop. Never eat a brush stroke to dismiss it.
  if (document.querySelector('#cfPanel[open]:not([hidden])')) {
    return { inside: target => !!target.closest('#cfPanel,#probeScope'), close: closeLabFactors };
  }
}

/** Consume the whole dismissal gesture before the canvas or floating movement stick sees it. */
export function bindMobileDismiss(enabled: () => boolean, closeDungeonDrawer: () => void, closeTools: () => void) {
  let down: { id: number; x: number; y: number; surface: Surface } | undefined;
  let suppressClick = false;
  const consume = (event: Event) => { event.preventDefault(); event.stopImmediatePropagation(); };
  window.addEventListener('pointerdown', event => {
    suppressClick = false;
    if (!enabled() || !event.isPrimary || event.button !== 0 || document.querySelector('dialog[open]')) return;
    if (!(event.target instanceof Element)) return;
    const target = event.target;
    if (target.closest('#hubDeath:not([hidden]),#dungeonRest:not([hidden])') || target.id === 'hubPauseLayer') return;
    if (target.closest('button,input,select,textarea,a,summary,label,[role=slider]')) return;
    const surface = activeSurface(closeDungeonDrawer, closeTools);
    if (!surface || surface.inside(target)) return;
    down = { id: event.pointerId, x: event.clientX, y: event.clientY, surface };
    consume(event);
  }, true);
  window.addEventListener('pointerup', event => {
    if (!down || down.id !== event.pointerId) return;
    const { x, y, surface } = down;
    down = undefined;
    suppressClick = true;
    consume(event);
    if (Math.hypot(x - event.clientX, y - event.clientY) <= 12) surface.close();
  }, true);
  window.addEventListener('pointercancel', event => {
    if (down?.id === event.pointerId) down = undefined;
  }, true);
  window.addEventListener('click', event => {
    if (suppressClick && event.detail) {
      suppressClick = false;
      consume(event);
    }
  }, true);
}
