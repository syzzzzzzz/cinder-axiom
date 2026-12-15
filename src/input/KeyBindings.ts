import { PhysicalChords } from './PhysicalChords';

const defaults = {
  left: 'KeyA', right: 'KeyD', thrust: 'KeyW', interact: 'KeyE', cast: 'KeyC', roll: 'ShiftLeft',
  dive: 'KeyS', slam: 'KeyX', kick: 'KeyF', fill: 'KeyG', throw: 'KeyT', pour: 'KeyV',
};
export type Action = keyof typeof defaults;
const actions = Object.keys(defaults) as Action[];
const labels: Record<Action, string> = {
  left: '左移', right: '右移', thrust: '跳跃 / 悬浮', interact: '交互 / 读牌', cast: '施法', roll: '翻滚',
  dive: '下潜 / 向下', slam: '下砸', kick: '踢击', fill: '拾取 / 灌装', throw: '抛掷', pour: '倾倒',
};
// Leave navigation, time controls, the codex, wand slots, menus, browser and IME keys alone.
const keys = [...'ABCDEFGHKLOQSTUVWXYZ'].map(v => 'Key' + v).concat('ShiftLeft');
const pairs = new Set([...keys, 'ShiftRight', 'Space', 'ArrowLeft', 'ArrowRight',
  'ArrowUp', 'ArrowDown', 'MouseLeft', 'MouseMiddle', 'MouseRight']);
const mouse = ['MouseLeft', 'MouseMiddle', 'MouseRight'];
export function pointerCode(button: number) { return mouse[button] ?? ''; }

function bindingCode(value: unknown) {
  if (typeof value !== 'string') return null;
  const pieces = value.split('+');
  if (pieces.length === 1) return keys.includes(value) || mouse.includes(value) ? value : null;
  if (pieces.length !== 2 || pieces[0] === pieces[1] || !pieces.every(part => pairs.has(part)) ||
      pieces.every(part => mouse.includes(part))) return null;
  return pieces.sort().join('+');
}

export function formatBinding(value: string) {
  return value.split('+').map(code => ({
    ShiftLeft: '左 Shift', ShiftRight: '右 Shift', Space: '空格', MouseLeft: '鼠标左键',
    MouseMiddle: '鼠标中键', MouseRight: '鼠标右键', ArrowUp: '↑', ArrowDown: '↓',
    ArrowLeft: '←', ArrowRight: '→',
  }[code] ?? code.replace(/^Key/, ''))).join(' + ');
}
const storageKey = 'cinder.controls.v1';
type Prefs = Pick<Storage, 'getItem' | 'setItem'>;
export type Held = 'left' | 'right' | 'thrust' | 'cast' | 'dive' | 'roll';

export class KeyBindings {
  private values = { ...defaults };
  readonly physical = new PhysicalChords(
    physical => this.resolve(physical),
    (a, b) => this.resolveChord(a, b),
    physical => this.isChordMember(physical),
  );
  private readonly pressed = new Map<string,Held>();
  constructor(private readonly store?: Prefs) {
    try {
      const v = JSON.parse(store?.getItem(storageKey) ?? 'null');
      // Existing v1 profiles do not contain the newly configurable dive action.
      const normalized = actions.map(a => bindingCode(v?.[a] ?? (a === 'dive' ? defaults[a] : undefined)));
      if (normalized.every(Boolean) && new Set(normalized).size === actions.length)
        actions.forEach((a, index) => { this.values[a] = normalized[index] ?? defaults[a]; });
    } catch { /* Optional storage; reject the entire invalid profile. */ }
  }
  get(action: Action) { return this.values[action]; }
  remap(action: Action, code: string) {
    const value = bindingCode(code);
    if (!actions.includes(action) || !value) return '此键保留给系统或菜单';
    const owner = actions.find(a => a !== action && this.values[a] === value);
    if (owner) return '已用于「' + labels[owner] + '」，请先改绑该动作';
    this.physical.cancelPending();
    this.values[action] = value;
    return this.save();
  }
  reset() {
    this.physical.cancelPending();
    this.values = { ...defaults };
    return this.save();
  }
  private save() {
    try {
      if (this.store) {
        this.store.setItem(storageKey, JSON.stringify(this.values));
        return '已保存至本机';
      }
    } catch { /* Private storage can reject writes. */ }
    return '仅本次生效（存储不可用）';
  }
  resolve(physical: string) {
    for (const a of actions) if (physical === this.values[a]) return defaults[a];
    if (physical === 'MouseLeft') return this.values.cast.includes('MouseLeft+') ? '' : 'KeyC';
    return keys.includes(physical) || mouse.includes(physical) ? '' : physical;
  }
  handles(physical: string) { return pairs.has(physical); }
  private isChordMember(code: string) {
    return actions.some(action => {
      const value = this.values[action], split = value.indexOf('+');
      return split >= 0 && (value.slice(0, split) === code || value.slice(split + 1) === code);
    });
  }
  private resolveChord(a: string, b: string) {
    const key = a < b ? a + '+' + b : b + '+' + a;
    for (const action of actions) if (this.values[action] === key) return defaults[action];
    return '';
  }
  press(physical: string, action: Held) {
    if (!this.pressed.has(physical)) this.pressed.set(physical, action);
  }
  down(action: Held) {
    for (const value of this.pressed.values()) if (value === action) return true;
    return false;
  }
  release(physical: string) {
    const action = this.pressed.get(physical);
    this.pressed.delete(physical);
    return action && !this.down(action) ? action : null;
  }
  cancelCast() {
    this.physical.cancelPending();
    for (const [key, action] of this.pressed) if (action === 'cast') this.pressed.delete(key);
  }
  clear() { this.physical.clear(); this.pressed.clear(); }
}

export function mountKeyBindings() {
  let store: Storage | undefined;
  try { store = window.localStorage; } catch { /* Private session */ }
  const bindings = new KeyBindings(store);
  const box = document.createElement('details');
  box.id = 'desktopControls';
  box.style.cssText = 'color:#d7e1ee;font:14px/1.5 system-ui';
  box.innerHTML = '<summary style="cursor:pointer;color:#ffda95">键盘与手柄</summary>' +
    '<small>点「录入」后按住两键，或按住键再点击录入区。游戏中两次按下需相差不超过 100ms。</small>';
  const status = document.createElement('output');
  status.id = 'bindingStatus';
  status.style.display = 'block';
  const reset = document.createElement('button');
  reset.id = 'resetBindings';
  reset.type = 'button';
  reset.textContent = '恢复默认键位';
  const pad = document.createElement('p');
  pad.textContent = '标准手柄：左摇杆移动，右摇杆瞄准，A 悬浮，B 翻滚，X 踢击，Y 交互，' +
    '十字键↓ 下砸，RT 施法，LB / RB 切杖，Start 暂停。';
  const capturePad = document.createElement('button');
  capturePad.id = 'bindingCapturePad';
  capturePad.type = 'button';
  capturePad.textContent = '在这里录入鼠标键';
  capturePad.hidden = true;
  const selects = new Map<Action, HTMLSelectElement>();
  let capture: Action | undefined;
  let first = '';
  const redraw = (action: Action, select: HTMLSelectElement) => {
    const value = bindings.get(action);
    select.querySelector('[data-custom]')?.remove();
    if (!keys.includes(value)) {
      const option = new Option(formatBinding(value), value);
      option.dataset.custom = '';
      select.add(option);
    }
    select.value = value;
  };
  const cancel = () => { capture = undefined; first = ''; capturePad.hidden = true; };
  const saveCapture = (value: string) => {
    if (!capture) return;
    status.textContent = bindings.remap(capture, value);
    const select = selects.get(capture);
    if (select) redraw(capture, select);
    cancel();
  };
  const record = (code: string) => {
    if (!capture) return;
    if (!bindings.handles(code)) {
      status.textContent = '此键保留给系统或菜单';
      cancel();
    } else if (first && first !== code) saveCapture(first + '+' + code);
    else if (!first) first = code;
  };
  window.addEventListener('keydown', event => {
    if (!capture) return;
    if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) {
      status.textContent = '不录入浏览器或输入法快捷键';
      cancel();
      return;
    }
    if (event.code !== 'Escape' && !bindings.handles(event.code)) {
      record(event.code);
      // Let browser-owned accelerators continue to the browser, not gameplay.
      event.stopImmediatePropagation();
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.repeat) return;
    if (event.code === 'Escape') cancel();
    else record(event.code);
  }, true);
  window.addEventListener('keyup', event => {
    if (!capture) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (first === event.code) saveCapture(first);
  }, true);
  capturePad.onpointerdown = event => {
    event.preventDefault();
    const physical = pointerCode(event.button);
    if (event.pointerType === 'mouse' && physical) {
      if (first) record(physical);
      else saveCapture(physical);
    }
  };
  capturePad.oncontextmenu = event => event.preventDefault();
  for (const type of ['blur', 'pagehide']) window.addEventListener(type, cancel);
  document.addEventListener('visibilitychange', () => { if (document.hidden) cancel(); });
  box.addEventListener('toggle', () => { if (!box.open) cancel(); });

  for (const action of actions) {
    const label = document.createElement('label'), select = document.createElement('select');
    label.textContent = labels[action];
    select.dataset.bind = action;
    select.style.cssText = 'color:#fff1cf;background:#162436;min-width:7rem;min-height:32px;border:1px solid #596378';
    for (const key of keys) select.add(new Option(formatBinding(key), key));
    redraw(action, select);
    select.onchange = () => {
      status.textContent = bindings.remap(action, select.value);
      redraw(action, select);
    };
    selects.set(action, select);
    label.append(select);
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.dataset.captureBind = action;
    edit.textContent = '录入';
    edit.setAttribute('aria-label', '录入「' + labels[action] + '」键位');
    edit.onclick = () => {
      capture = action;
      first = '';
      capturePad.hidden = false;
      status.textContent = '按下单键或两键组合 · Esc 取消';
    };
    box.append(label, edit);
  }
  reset.onclick = () => {
    status.textContent = bindings.reset();
    cancel();
    for (const [action, select] of selects) redraw(action, select);
  };
  box.append(status, capturePad, reset, pad);
  document.getElementById('hubHome')?.before(box);
  return bindings;
}
