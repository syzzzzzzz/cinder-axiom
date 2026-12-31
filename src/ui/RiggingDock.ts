import { tankLevel } from '../gameplay/RigEnergy';
import { line } from '../i18n/Expedition';
import { t, term } from '../i18n/messages';
import { beginReload, canBuild, fillCartridge, isModular, nearbyStation, toolbox } from '../gameplay/DungeonRigging';
import { FIELD_LOCK, RELOAD_TICKS } from '../gameplay/PartsInventory';
import { ALL_PARTS as PARTS } from '../gameplay/ModularWeapons';
import type { DungeonLab } from '../gameplay/DungeonLab';
import { control, node } from './WandInspector';
import './rigging-dock.css';

export class RiggingDock {
  readonly root = node('aside');
  private readonly tools = control(t('改装'), () => this.open());
  private readonly reload = control(t('弹仓'), () => {});
  private readonly fill = control(t('灌装'), () => this.scoop());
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
    this.bindReload();
    this.fill.dataset.rig = 'fill';
    this.progress.max = RELOAD_TICKS;
    this.progress.setAttribute('aria-label', t('更换弹仓进度'));
    this.notice.setAttribute('role', 'status');
    this.level.id = 'payloadLevel';
    this.level.max = 24;
    this.level.setAttribute('aria-label', t('实体弹仓液位'));
    this.reload.append(this.level);
    this.root.append(this.tools, this.reload, this.fill, this.progress, this.notice);
    mount.append(this.root);
  }
  private bindReload() {
    // Chromium may omit click for a non-primary touch while a cast still owns the primary finger.
    let finger = -1;
    this.reload.onpointerdown = e => {
      if (e.pointerType !== 'touch' || e.button !== 0 || finger >= 0) return;
      e.preventDefault();
      finger = e.pointerId;
      this.reload.setPointerCapture(finger);
    };
    this.reload.onpointerup = e => {
      if (e.pointerId !== finger) return;
      finger = -1;
      const b = this.reload.getBoundingClientRect();
      if (e.clientX >= b.left && e.clientX <= b.right && e.clientY >= b.top && e.clientY <= b.bottom) this.cycle();
    };
    const cancel = (e: PointerEvent) => { if (e.pointerId === finger) finger = -1; };
    this.reload.onpointercancel = this.reload.onlostpointercapture = cancel;
    window.addEventListener('blur', () => { finger = -1; });
    this.reload.onclick = e => { if (!(e instanceof PointerEvent) || e.pointerType !== 'touch') this.cycle(); };
  }
  open() {
    if (canBuild(this.lab())) this.request();
    else this.status(FIELD_LOCK);
  }
  cycle() {
    if (this.root.hidden) return;
    if (beginReload(this.lab())) this.status('');
    else if (!toolbox(this.lab()).reload) {
      const w = this.lab().wizard.wands, slot = w.slots[w.selected];
      this.status(!slot?.rig ? line('先切到框架杖', 'Select a rig first') :
        slot.aliquot ? line('先打出已灌装介质', 'Fire the extra dose first') :
        line('无其他可用弹仓', 'No other available payload'));
    }
    this.update(true);
  }
  scoop() {
    if (this.root.hidden) return;
    const n = fillCartridge(this.lab());
    this.status(n ? t('灌入 ') + n + t(' 格介质') : t('靠近与当前弹仓相符的物质再抽吸'));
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
    const label = entry ? term(entry.name) : t('改装');
    if (this.tools.textContent !== label) this.tools.textContent = label;
    const q = d.run.parts?.reload;
    const slot = d.wizard.wands.slots[d.wizard.wands.selected], id = slot?.rig?.PAYLOAD;
    const state = q ? t('换弹中') : slot?.overheated ? t('过热 · 冷却中') : id ? term(PARTS[id].name) : t('无弹仓');
    const volume = tankLevel(slot);
    // Oil is finite: the fallback still shoots, but cannot leave fuel on the floor.
    const suffix = id === 'oil' ? (volume ? ' · ' + volume + '/24' : line(' · 空仓直射',' · dry shot')) :
      volume > 0 ? line(' · 灌装 +', ' · dose +') + volume :
      id && !q && !slot?.overheated ? line(' · 常备', ' · base') : '';
    const labelText = state + suffix;
    if (this.reload.firstChild?.textContent !== labelText) {
      if (this.reload.firstChild === this.level) this.reload.prepend(document.createTextNode(labelText));
      else if (this.reload.firstChild) this.reload.firstChild.textContent = labelText;
    }
    this.level.value = volume;
    this.level.hidden = !id || volume <= 0;
    this.reload.setAttribute('aria-label', labelText);
    this.reload.dataset.hot = String(!!slot?.overheated);
    this.reload.title = t('R · 更换当前物质弹仓') + (slot?.heat ? t(' · 枪身热量 ') + Math.round(slot.heat) + '%' : '');
    this.progress.hidden = !q;
    if (q) this.progress.value = RELOAD_TICKS - q.remaining;
    this.fill.hidden = !id || id === 'empty';
  }
}
