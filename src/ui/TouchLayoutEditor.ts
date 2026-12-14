import { dismissOnBackdrop } from './MobileDismiss';
import { mountToolDrawer } from './TouchToolDrawer';
import { geometry, KEY_NAMES, touchLayout, type KeyId, type TouchLayout } from '../input/TouchLayout';
import './touch-controls.css';
import './mobile-interaction.css';
export { touchLayout };

const keys = Object.keys(KEY_NAMES) as KeyId[];
const node = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '') => {
  const e = document.createElement(tag);
  e.textContent = text;
  return e;
};
const idFor = (e: HTMLElement) => e.dataset.touchId as KeyId;

function applyGeometry(root: HTMLElement, width: number, height: number, config: TouchLayout) {
  if (width <= 0 || height <= 0) return;
  root.style.setProperty('--touch-opacity', String(config.opacity));
  for (const e of root.querySelectorAll<HTMLElement>('[data-touch-id]')) {
    const id = idFor(e);
    if (!KEY_NAMES[id]) continue;
    const g = geometry(id, width, height, config);
    e.style.setProperty('--tx', g.x + 'px');
    e.style.setProperty('--ty', g.y + 'px');
    e.style.setProperty('--ts', g.size + 'px');
  }
}

function openDesigner() {
  const panel = node('dialog');
  panel.className = 'touch-designer';
  panel.setAttribute('aria-label', '触控键位编辑器');
  const field = node('div');
  field.className = 'touch-designer-field';
  const bar = node('header'), choose = node('select'), close = node('button', '完成');
  choose.setAttribute('aria-label', '编辑布局类型');
  choose.add(new Option('战斗键位', 'play'));
  choose.add(new Option('实验工具', 'tools'));
  bar.append(node('span', '拖动按键调整位置'), choose, close);
  panel.append(field, bar);
  document.body.append(panel);
  panel.showModal();
  let active: { id: KeyId; finger: number; dx: number; dy: number } | undefined;
  for (const id of keys) {
    const b = node('button', KEY_NAMES[id]);
    b.dataset.touchId = id;
    b.title = '拖动；方向键每次微调 1%，按住 Shift 调整 5%';
    b.onkeydown = e => {
      const dx = Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft');
      const dy = Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp');
      if (!dx && !dy) return;
      e.preventDefault(); e.stopPropagation();
      const g = geometry(id, field.clientWidth, field.clientHeight, touchLayout.get()), step = e.shiftKey ? 5 : 1;
      const x = 100 * g.x / field.clientWidth + dx * step, y = 100 * g.y / field.clientHeight + dy * step;
      touchLayout.update({ positions: { ...touchLayout.get().positions, [id]: { x, y } } });
      sync();
    };
    b.onpointerdown = e => {
      if (active) return;
      const r = b.getBoundingClientRect();
      active = { id, finger: e.pointerId, dx: e.clientX - r.x - r.width / 2, dy: e.clientY - r.y - r.height / 2 };
      b.setPointerCapture(e.pointerId);
    };
    b.onpointermove = e => {
      if (active?.id !== id || active.finger !== e.pointerId) return;
      const r = field.getBoundingClientRect(), g = geometry(id, r.width, r.height, touchLayout.get());
      const x = Math.max(g.size / 2, Math.min(r.width - g.size / 2, e.clientX - active.dx - r.left));
      const y = Math.max(g.size / 2, Math.min(r.height - g.size / 2, e.clientY - active.dy - r.top));
      b.style.setProperty('--tx', x + 'px');
      b.style.setProperty('--ty', y + 'px');
    };
    b.onpointerup = e => {
      if (active?.id !== id || active.finger !== e.pointerId) return;
      const x = 100 * parseFloat(b.style.getPropertyValue('--tx')) / field.clientWidth;
      const y = 100 * parseFloat(b.style.getPropertyValue('--ty')) / field.clientHeight;
      active = undefined;
      touchLayout.update({ positions: { ...touchLayout.get().positions, [id]: { x, y } } });
    };
    b.onlostpointercapture = () => { active = undefined; sync(); };
    field.append(b);
  }
  const sync = () => {
    applyGeometry(field, field.clientWidth, field.clientHeight, touchLayout.get());
    field.dataset.mode = choose.value;
  };
  const observer = new ResizeObserver(sync);
  observer.observe(field);
  close.onclick = () => panel.close();
  dismissOnBackdrop(field, () => panel.close());
  choose.onchange = sync;
  panel.onclose = () => { observer.disconnect(); panel.remove(); };
  sync();
  return panel;
}

function settings() {
  const box = node('details'), body = node('div');
  box.id = 'touch-settings';
  const summary = node('summary', '触控操作');
  box.append(summary, body);
  const syncers: (() => void)[] = [];
  function select<K extends 'mode' | 'assist' | 'floating'>(key: K, name: string, choices: [string, string][]) {
    const row = node('label', name), input = node('select');
    for (const [v, label] of choices) input.add(new Option(label, v));
    input.onchange = () => touchLayout.update({ [key]: key === 'mode' ? input.value : input.value === 'true' });
    row.append(input);
    body.append(row);
    syncers.push(() => { input.value = String(touchLayout.get()[key]); });
  }
  select('mode', '触控层', [['auto', '自动识别'], ['on', '强制开启'], ['off', '强制关闭']]);
  select('floating', '移动摇杆', [['true', '浮动'], ['false', '固定']]);
  select('assist', '轻点辅助瞄准', [['true', '开启'], ['false', '关闭']]);
  function slider(key: 'scale' | 'opacity' | 'radius' | 'deadzone', label: string, min: number, max: number) {
    const row = node('label', label), input = node('input'), output = node('output');
    input.type = 'range';
    input.min = String(min); input.max = String(max); input.step = key === 'radius' ? '1' : '.01';
    input.oninput = () => touchLayout.update({ [key]: input.valueAsNumber });
    row.append(output, input);
    body.append(row);
    syncers.push(() => {
      input.value = String(touchLayout.get()[key]);
      output.value = key === 'radius' ? input.value + ' px' : Math.round(input.valueAsNumber * 100) + '%';
    });
  }
  slider('scale', '按键大小', .8, 1.35);
  slider('opacity', '按键透明度', .25, .9);
  slider('radius', '摇杆半径', 30, 64);
  slider('deadzone', '摇杆死区', .05, .4);
  const edit = node('button', '拖动编辑键位'), reset = node('button', '恢复默认布局');
  let designer: HTMLDialogElement | undefined;
  edit.onclick = () => { designer = openDesigner(); };
  reset.onclick = () => touchLayout.reset();
  body.append(edit, reset);
  const host = document.querySelector('#hubPauseLayer > div');
  host?.insertBefore(box, host.querySelector('#hubHome'));
  const sync = () => syncers.forEach(fn => fn());
  touchLayout.subscribe(sync);
  sync();
  return () => !!designer?.open;
}

export function mountTouchLayout(root: HTMLElement) {
  document.body.classList.add('has-touch-controls');
  const editing = settings();
  mountToolDrawer(root);
  const media = window.matchMedia('(pointer: coarse)');
  // Some fine-pointer hybrids and virtual desktops advertise maxTouchPoints despite no touch usage.
  let touched = false;
  const enabled = () => {
    const mode = touchLayout.get().mode;
    return mode === 'on' || (mode === 'auto' && (touched || media.matches));
  };
  const hint = node('aside'), dismiss = node('button', '×');
  hint.id = 'touch-orientation';
  hint.append(node('span', '横屏可看得更远'), dismiss);
  dismiss.setAttribute('aria-label', '关闭横屏建议');
  document.body.append(hint);
  try { hint.hidden = sessionStorage.getItem('mininoita_rotation_hint') === 'off'; } catch { /* optional */ }
  dismiss.onclick = () => {
    hint.hidden = true;
    try { sessionStorage.setItem('mininoita_rotation_hint', 'off'); } catch { /* optional */ }
  };
  const update = () => {
    document.body.classList.toggle('touch-enabled', enabled());
    applyGeometry(root, root.clientWidth, root.clientHeight, touchLayout.get());
  };
  const first = (e: Event) => { if (!touched && e.isTrusted) { touched = true; update(); } };
  window.addEventListener('pointerdown', e => { if (e.pointerType === 'touch') first(e); }, true);
  window.addEventListener('touchstart', first, { capture: true, passive: true });
  media.addEventListener('change', update);
  new ResizeObserver(update).observe(root);
  touchLayout.subscribe(update);
  update();
  const joystick = () => touchLayout.get().floating ? 'floating' as const : 'fixed' as const;
  return { root, editing, enabled, joystick };
}
