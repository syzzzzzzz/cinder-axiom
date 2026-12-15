import { appendLabBrushButtons } from './LabBrushes';
export function get<T extends HTMLElement>(id: string) {
  return document.getElementById(id) as T;
}
export let canvas = get<HTMLCanvasElement>('world');
export function replaceCanvas() {
  const next = canvas.cloneNode(false) as HTMLCanvasElement;
  canvas.replaceWith(next);
  canvas = next;
  return canvas;
}
export const overlay = get<HTMLCanvasElement>('overlay'),
  notice = get<HTMLParagraphElement>('notice');
export const radius = get<HTMLInputElement>('radius'),
  dispersion = get<HTMLInputElement>('dispersion'),
  debug = get<HTMLInputElement>('debug');
export const pause = get<HTMLButtonElement>('pause'),
  step = get<HTMLButtonElement>('step'),
  reset = get<HTMLButtonElement>('reset'),
  clear = get<HTMLButtonElement>('clear');
export const fps = get('fps'),
  active = get('active'),
  state = get('state');
appendLabBrushButtons(document.querySelector('.palette [aria-label="绘画材质"]'));
const materialButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('button[data-m]'));
export let material = 2;
export function select(index: number) {
  if (index < 0 || index >= materialButtons.length) return;
  material = Number(materialButtons[index].dataset.m);
  canvas.dispatchEvent(new Event('brush-material-selected', { bubbles: true }));
  for (let i = 0; i < materialButtons.length; i++)
    materialButtons[i].setAttribute('aria-pressed', String(i === index));
}
for (let i = 0; i < materialButtons.length; i++) materialButtons[i].onclick = () => select(i);
radius.oninput = () => {
  get('radiusValue').textContent = radius.value + ' px';
};
dispersion.oninput = () => {
  get('dispersionValue').textContent = dispersion.value + ' px';
};
export function showPause(paused: boolean) {
  pause.textContent = paused ? '继续' : '暂停';
  step.disabled = !paused;
  state.textContent = (paused ? '已暂停' : '运行中') + ' · 480 × 270';
}
