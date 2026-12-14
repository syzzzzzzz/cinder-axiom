import type { KeyId } from '../input/TouchLayout';

/** All paths authored in a 24px view box; the mask uses the control's CSS color. */
const paths: Partial<Record<KeyId, string>> = {
  stick: 'M12 3v18M3 12h18M9 6l3-3 3 3m-6 12 3 3 3-3M6 9l-3 3 3 3m12-6 3 3-3 3',
  cast: 'M4 4v5m0-5h5m11 0h-5m5 0v5m0 11v-5m0 5h-5M4 15v5h5m3-12 4 4-4 4-4-4z',
  jump: 'M4 13l8-8 8 8m-12 3 4-4 4 4m-4-3v7',
  interact: 'M12 3l9 9-9 9-9-9zm0 5v8m-4-4h8',
  dash: 'M2 8h6M1 12h7m-4 4h4m3-10 8 6-8 6m6-12 6 6-6 6',
  dive: 'M4 11l8 8 8-8M8 8l4 4 4-4m-4-5v9',
  kick: 'M5 5l6 4-3 4 11 1 2 3-14 2-2-3 4-6z',
  pause: 'M8 5v14m8-14v14',
  codex: 'M12 6v15M3 4h6l3 2 3-2h6v14h-6l-3 3-3-3H3z',
  inspect: 'M4 12s3-6 8-6 8 6 8 6-3 6-8 6-8-6-8-6zm8-3 3 3-3 3-3-3z',
  drawer: 'M4 6h16v13H4zm0 6h16m-9 3h2',
  wand1: 'M10 8l2-2v12m-3 0h6',
  wand2: 'M9 9a3 3 0 0 1 6 0c0 2-4 4-6 8h6',
  wand3: 'M9 6h6l-3 5c5 0 4 7-2 7',
  wand4: 'M14 17V6l-5 7h7',
};

export function markTouchGlyph(el: HTMLElement, id: KeyId) {
  const path = paths[id];
  if (!path) return;
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">' +
    '<path fill="none" stroke="white" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" d="' +
    path + '"/></svg>';
  el.style.setProperty('--touch-glyph', 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")');
  el.dataset.glyph = 'true';
}
