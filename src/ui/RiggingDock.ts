import { beginReload, canBuild, fillCartridge, isModular, nearbyStation, toolbox } from '../gameplay/DungeonRigging';
import { FIELD_LOCK, RELOAD_TICKS } from '../gameplay/PartsInventory';
import { PARTS } from '../gameplay/ModularWeapons';
import type { DungeonLab } from '../gameplay/DungeonLab';
import { control, node } from './WandInspector';
import './rigging-dock.css';

export class RiggingDock {
  readonly root = node('aside');
  private readonly tools = control('改装', () => this.open());
  private readonly reload = control('弹仓', () => this.cycle());
  private readonly fill = control('灌装', () => this.scoop());
  private readonly progress = node('progress');
  private readonly level = node('meter');
  private readonly notice = node('span');
  private timer = 0;
  constructor(mount: HTMLElement, private readonly lab: () => DungeonLab,
    private readonly request: () => void, private readonly stop: () => void) {
    this.root.id = 'riggingDock';
    this.root.hidden = true;
    this.tools.dataset.rig = 'bench';
    this.reload.dataset.rig = 'reload';
    this.fill.dataset.rig = 'fill';
    this.progress.max = RELOAD_TICKS;
    this.progress.setAttribute('aria-label', '更换弹仓进度');
    this.notice.setAttribute('role', 'status');
    this.level.id = 'payloadLevel';
    this.level.max = 24;
    this.level.setAttribute('aria-label', '实体弹仓液位');
    this.reload.append(this.level);
    this.root.append(this.tools, this.reload, this.fill, this.progress, this.notice);
    mount.append(this.root);
  }
  open() {
    if (canBuild(this.lab())) this.request();
    else this.status(FIELD_LOCK);
  }
  cycle() {
    if (this.root.hidden) return;
    if (beginReload(this.lab())) { this.status(''); this.stop(); }
    else if (!toolbox(this.lab()).reload) this.status('没有可换的弹仓，或须先打空已灌装介质');
    this.update(true);
  }
  scoop() {
    if (this.root.hidden) return;
    const n = fillCartridge(this.lab());
    this.status(n ? '灌入 ' + n + ' 格介质' : '靠近与当前弹仓相符的物质再抽吸');
    if (n) this.stop();
  }
  private status(label: string) {
    this.notice.textContent = label;
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => { this.notice.textContent = ''; }, 3100);
  }
  update(active: boolean) {
    const d = this.lab();
    this.root.hidden = !active || !isModular(d) || d.run.state !== 'playing' ||
      !!document.querySelector('dialog[open]') || d.wizard.player.dead;
    if (this.root.hidden) return;
    const entry = nearbyStation(d);
    const label = entry ? entry.name : '改装';
    if (this.tools.textContent !== label) this.tools.textContent = label;
    const q = d.run.parts?.reload;
    const slot = d.wizard.wands.slots[d.wizard.wands.selected], id = slot?.rig?.PAYLOAD;
    const state = q ? '换弹中' : slot?.overheated ? '过热 · 冷却中' : id ? PARTS[id].name : '无弹仓';
    const volume = slot?.aliquot ?? 0;
    const labelText = state + (id && id !== 'empty' ? ' ' + volume + '/24' : '');
    if (this.reload.firstChild?.textContent !== labelText) {
      if (this.reload.firstChild === this.level) this.reload.prepend(document.createTextNode(labelText));
      else if (this.reload.firstChild) this.reload.firstChild.textContent = labelText;
    }
    this.level.value = volume;
    this.level.hidden = !id || id === 'empty';
    this.reload.dataset.hot = String(!!slot?.overheated);
    this.reload.title = 'R · 更换当前物质弹仓' + (slot?.heat ? ' · 枪身热量 ' + Math.round(slot.heat) + '%' : '');
    this.progress.hidden = !q;
    if (q) this.progress.value = RELOAD_TICKS - q.remaining;
    this.fill.hidden = !id || id === 'empty';
  }
}
