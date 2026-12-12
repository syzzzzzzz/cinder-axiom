let lowMotion = false;
const key = 'cinder.reducedMotion';
export const reducedMotion = () => lowMotion;
export const preferReducedMotion = (on: boolean) => { lowMotion = on; };
export const screenShake = (value: number | undefined) => lowMotion ? 0 : value ?? 0;
export const presentationZoom = (value: number | undefined) => lowMotion ? 1 : value ?? 1;

export function bindVisualPreferences(doc: Document, terrain: HTMLInputElement) {
  let system = false;
  try { system = doc.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches === true; } catch { /* optional */ }
  try {
    const saved = localStorage.getItem(key);
    lowMotion = saved === null ? system : saved === 'on';
  } catch { lowMotion = system; }
  const inputs = doc.querySelectorAll<HTMLInputElement>('[data-motion-pref]');
  const patterns = doc.querySelectorAll<HTMLInputElement>('[data-pattern-pref]');
  function paint() {
    doc.documentElement.dataset.motion = lowMotion ? 'reduced' : 'full';
    for (const input of inputs) input.checked = lowMotion;
    for (const pattern of patterns) pattern.checked = terrain.checked;
  }
  for (const input of inputs) input.onchange = () => {
    preferReducedMotion(input.checked);
    try { localStorage.setItem(key, lowMotion ? 'on' : 'off'); } catch { /* current frame still respects the choice */ }
    paint();
  };
  for (const pattern of patterns) pattern.onchange = () => {
    terrain.checked = pattern.checked;
    terrain.dispatchEvent(new Event('change'));
  };
  terrain.addEventListener('change', paint);
  paint();
}
