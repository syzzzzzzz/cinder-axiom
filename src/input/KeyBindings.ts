const defaults = {
  left: 'KeyA', right: 'KeyD', thrust: 'KeyW', interact: 'KeyE', cast: 'KeyC', roll: 'ShiftLeft',
  slam: 'KeyX', kick: 'KeyF', fill: 'KeyG', throw: 'KeyT', pour: 'KeyV',
};
type Action = keyof typeof defaults;
const actions = Object.keys(defaults) as Action[];
const labels: Record<Action, string> = {
  left: '左移', right: '右移', thrust: '跳跃 / 悬浮', interact: '交互 / 读牌', cast: '施法', roll: '翻滚',
  slam: '下砸', kick: '踢击', fill: '拾取 / 灌装', throw: '抛掷', pour: '倾倒',
};
// Leave navigation, time controls, the codex, wand slots, menus, browser and IME keys alone.
const keys = [...'ABCDEFGHKLOQTUVWXYZ'].map(v => 'Key' + v).concat('ShiftLeft');
const storageKey = 'cinder.controls.v1';
type Prefs = Pick<Storage, 'getItem' | 'setItem'>;
export type Held = 'left' | 'right' | 'thrust' | 'cast';

export class KeyBindings {
  private values = { ...defaults };
  private readonly pressed = new Map<string,Held>();
  constructor(private readonly store?: Prefs) {
    try {
      const v = JSON.parse(store?.getItem(storageKey) ?? 'null');
      if (v && actions.every(a => keys.includes(v[a])) && new Set(actions.map(a => v[a])).size === actions.length)
        for (const a of actions) this.values[a] = v[a];
    } catch { /* Optional storage; reject the entire invalid profile. */ }
  }
  get(action: Action) { return this.values[action]; }
  remap(action: Action, code: string) {
    if (!actions.includes(action) || !keys.includes(code)) return '此键保留给系统或菜单';
    const owner = actions.find(a => a !== action && this.values[a] === code);
    if (owner) return '已用于「' + labels[owner] + '」，请先改绑该动作';
    this.values[action] = code;
    return this.save();
  }
  reset() {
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
    return keys.includes(physical) ? '' : physical;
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
    for (const [key, action] of this.pressed) if (action === 'cast') this.pressed.delete(key);
  }
  clear() { this.pressed.clear(); }
}

export function mountKeyBindings() {
  let store: Storage | undefined;
  try { store = window.localStorage; } catch { /* Private session */ }
  const bindings = new KeyBindings(store);
  const box = document.createElement('details');
  box.id = 'desktopControls';
  box.style.cssText = 'color:#d7e1ee;font:14px/1.5 system-ui';
  box.innerHTML = '<summary style="cursor:pointer;color:#ffda95">键盘与手柄</summary>' +
    '<small>方向键、空格、右 Shift、S 与鼠标仍可用。圣山工坊沿用 A / D / E。</small>';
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
  const selects = new Map<Action,HTMLSelectElement>();
  for (const action of actions) {
    const label = document.createElement('label'), select = document.createElement('select');
    label.textContent = labels[action];
    select.dataset.bind = action;
    select.style.cssText = 'color:#fff1cf;background:#162436;min-width:7rem;min-height:32px;border:1px solid #596378';
    for (const key of keys) select.add(new Option(key === 'ShiftLeft' ? '左 Shift' : key.slice(3), key));
    select.value = bindings.get(action);
    select.onchange = () => {
      status.textContent = bindings.remap(action, select.value);
      select.value = bindings.get(action);
    };
    selects.set(action, select);
    label.append(select);
    box.append(label);
  }
  reset.onclick = () => {
    status.textContent = bindings.reset();
    for (const [action, select] of selects) select.value = bindings.get(action);
  };
  box.append(status, reset, pad);
  document.getElementById('hubHome')?.before(box);
  return bindings;
}
