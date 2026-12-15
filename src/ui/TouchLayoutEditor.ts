import { dismissOnBackdrop } from './MobileDismiss';
import { term } from '../i18n/messages';
import { mountToolDrawer } from './TouchToolDrawer';
import { geometry, landscapeStick, KEY_NAMES, touchLayout, type KeyId, type TouchLayout } from '../input/TouchLayout';
import './touch-controls.css';
import './mobile-interaction.css';
export { touchLayout };

const keys = Object.keys(KEY_NAMES) as KeyId[];
const node = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '') => {
  const e = document.createElement(tag);
  e.textContent = term(text);
  return e;
};
const idFor = (e: HTMLElement) => e.dataset.touchId as KeyId;

function applyGeometry(root: HTMLElement, width: number, height: number, config: TouchLayout) {
  root.style.setProperty('--touch-opacity', String(config.opacity));
  if (width <= 0 || height <= 0) return;
  for (const e of root.querySelectorAll<HTMLElement>('[data-touch-id]')) {
    const id = idFor(e);
    if (!KEY_NAMES[id]) continue;
    const g = geometry(id, width, height, config);
    e.style.setProperty('--tx', g.x + 'px');
    e.style.setProperty('--ty', g.y + 'px');
    e.style.setProperty('--ts', g.size + 'px');
    if (id === 'stick') {
      const stick = landscapeStick(width, height, config);
      e.style.setProperty('--stick-x', stick.x + 'px');
      e.style.setProperty('--stick-y', stick.y + 'px');
      e.style.setProperty('--stick-size', stick.size + 'px');
    }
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
  if (matchMedia('(orientation: landscape)').matches) choose.add(new Option(term('横屏摇杆'), 'stick'));
  choose.add(new Option(term('战斗键位'), 'play'));
  choose.add(new Option(term('实验工具'), 'tools'));
  bar.append(node('span', '拖动调整位置，松手保存'), choose, close);
  panel.append(field, bar);
  document.body.append(panel);
  panel.showModal();
  let active: { id: KeyId; finger: number; dx: number; dy: number; moved: boolean } | undefined;
  const anchor = (id: KeyId, point?: {x:number;y:number}) => {
    const w = field.clientWidth, h = field.clientHeight, config = touchLayout.get();
    if (id === 'stick' && choose.value === 'stick') return landscapeStick(w, h, config, point);
    const g = geometry(id, w, h, config);
    if (!point) return g;
    g.x = Math.max(g.size / 2, Math.min(w - g.size / 2, point.x));
    g.y = Math.max(g.size / 2, Math.min(h - g.size / 2, point.y));
    return g;
  };
  function save(id: KeyId, left: number, top: number) {
    const x = 100 * left / field.clientWidth, y = 100 * top / field.clientHeight;
    touchLayout.update({ positions: { ...touchLayout.get().positions, [id]: { x, y } } });
    sync();
  }
  for (const id of keys) {
    const b = node('button', KEY_NAMES[id]);
    b.dataset.touchId = id;
    b.title = '拖动；方向键每次微调 1%，按住 Shift 调整 5%';
    b.onkeydown = e => {
      const dx = Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft');
      const dy = Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp');
      if (!dx && !dy) return;
      e.preventDefault(); e.stopPropagation();
      const g = anchor(id), step = e.shiftKey ? .05 : .01;
      save(id, g.x + dx * field.clientWidth * step, g.y + dy * field.clientHeight * step);
    };
    b.onpointerdown = e => {
      if (active) return;
      const r = b.getBoundingClientRect();
      active = { id, finger: e.pointerId, moved: false,
        dx: e.clientX - r.x - r.width / 2, dy: e.clientY - r.y - r.height / 2 };
      b.setPointerCapture(e.pointerId);
    };
    b.onpointermove = e => {
      if (active?.id !== id || active.finger !== e.pointerId) return;
      active.moved = true;
      const r = field.getBoundingClientRect();
      const g = anchor(id, { x: e.clientX - active.dx - r.left, y: e.clientY - active.dy - r.top });
      b.style.left = g.x + 'px';
      b.style.top = g.y + 'px';
    };
    b.onpointerup = e => {
      if (active?.id !== id || active.finger !== e.pointerId) return;
      if (active.moved) save(id, parseFloat(b.style.left), parseFloat(b.style.top));
    };
    b.onlostpointercapture = e => {
      if (active?.finger !== e.pointerId) return;
      active = undefined;
      b.style.removeProperty('left'); b.style.removeProperty('top'); sync();
    };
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
  const summary = node('summary', '触控 · 摇杆位置与点射');
  box.append(summary, body);
  const syncers: (() => void)[] = [];
  function select<K extends 'mode' | 'assist' | 'floating'>(key: K, name: string, choices: [string, string][]) {
    const row = node('label', name), input = node('select');
    for (const [v, label] of choices) input.add(new Option(term(label), v));
    input.onchange = () => touchLayout.update({ [key]: key === 'mode' ? input.value : input.value === 'true' });
    row.append(input);
    body.append(row);
    syncers.push(() => { input.value = String(touchLayout.get()[key]); });
  }
  select('mode', '触控层', [['auto', '自动识别'], ['on', '强制开启'], ['off', '强制关闭']]);
  select('floating', '移动摇杆', [['true', '浮动 · 左下任意起推'], ['false', '固定在设定位置']]);
  select('assist', '点射自动索敌', [['true', '开启'], ['false', '关闭']]);
  function slider(key: 'scale' | 'opacity' | 'radius' | 'deadzone', label: string, min: number, max: number) {
    const row = node('label', label), input = node('input'), output = node('output');
    input.type = 'range';
    input.id = 'touch-' + key;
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
  slider('opacity', '触控键透明度', .20, .80);
  slider('radius', '摇杆半径', 30, 64);
  slider('deadzone', '摇杆死区', .05, .4);
  const edit = node('button', '调整摇杆与键位'), reset = node('button', '恢复默认布局');
  let designer: HTMLDialogElement | undefined;
  edit.onclick = () => { designer = openDesigner(); };
  reset.onclick = () => touchLayout.reset();
  body.prepend(edit, node('small', '拖出摇杆圈也能移动。轻点射击，拖动瞄准，长按连发。'));
  body.append(reset);
  const host = document.querySelector('#hubPauseLayer > div');
  host?.querySelector('#hubResume')?.after(box);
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
