import { PARTS as CORE_PARTS } from '../gameplay/ModularWeapons';
import { rigLabel } from '../i18n/rig';
import { t, term } from '../i18n/messages';
import { ALL_PARTS as PARTS, SLOTS, readyRig, rigStats, type PartId,
  type Rig, type RigSlot } from '../gameplay/ModularWeapons';
import { control, node } from './WandInspector';
import { dismissOnBackdrop } from './MobileDismiss';
import { RigPreview } from './RigPreview';
import './rigging-bench.css';

export interface RiggingController {
  canBuild(): boolean;
  equipped(frame: number): Rig;
  parts(): readonly PartId[];
  change(frame: number, slot: RigSlot, part: PartId | null): boolean;
  known(id: PartId): boolean;
  clue(id: PartId): string;
  recipes(): readonly { name: string; rig: Rig }[];
  save(frame: number, name: string): boolean;
  apply(frame: number, name: string): boolean;
  aliquot?(frame: number): number;
  relics?(mount: HTMLElement): void;
  onClose(): void;
  onTrial?(frame: number, rig: Rig): void;
}

type Page = 'shop' | 'relics' | 'recipes' | 'codex';
const labels = { CHASSIS: t('膛体'), PAYLOAD: t('弹仓'), FIELD_MOD: t('场域'), COUPLER: t('触发阀') };
const tabs = { shop: t('改装'), relics: t('遗物法杖'), recipes: t('配方'), codex: t('图鉴') };
const short = (v: number) => Number(v.toFixed(2)).toString();
const caution = (id: PartId) => id === 'drill' || id === 'acid' || id === 'thermite' ? '⚠ ' : '';
const symbols: Record<PartId, string> = {
  jet: 'M2 8h11l5-3v14l-5-3H2ZM21 7v10M6 8v8',
  superrail:'M2 6h20M2 18h20M6 3v18M18 3v18m-5-12-3 4h4l-2 3',
  thermite:'M5 5h14v14H5zM3 2h18M12 7l-4 9h8z',
  rail: 'M3 5h18v4H3zM3 15h18v4H3zM6 5v14M17 5v14',
  prism: 'M12 3l10 17H2zM1 11h10l11 3m-11-3 11-3',
  mortar: 'M3 14 15 2l6 6-12 12zM5 22h14M15 14l3 7',
  pulse: 'M3 8h5v8H3zM11 7q4 5 0 10M15 5q5 7 0 14M19 2q6 10 0 20',
  drill: 'M2 6v12l19-6zM6 7l-1 10M10 9l-1 7M14 10l-1 4',
  empty: 'M12 2 20 6v12l-8 4-8-4V6zM8 12h8',
  iron: 'M9 6a3 3 0 1 1 6 0 3 3 0 1 1-6 0M2 16a4 4 0 1 1 8 0 4 4 0 1 1-8 0M14 16h7m-3-3v6',
  oil: 'M12 2C9 8 5 10 5 15a7 7 0 0 0 14 0c0-5-4-7-7-13ZM9 14q-1 4 3 4',
  brine: 'M4 6h16v14H4zM4 13q4-5 8 0t8 0M7 3h10M8 17h1m6-8h1',
  mercury: 'M4 14a8 8 0 1 1 16 0 8 8 0 1 1-16 0M8 10l3-2m4-5 4 2',
  acid: 'M8 3h8m-6 1v7l-7 9q-1 1 2 1h14q3 0 2-1l-7-9V4M8 15h8M11 18h2',
  igniter: 'M12 2Q13 9 6 12L5 9Q0 22 12 22T17 8L16 12ZM12 16l-2 4h4z',
  electrode: 'M14 2 4 14h7l-1 8 10-13h-7z',
  flux: 'M2 12h3c0-10 6-10 6 0s-3 10-3 0 8-10 8 0-3 10-3 0 6-10 6 0h3',
  magnet: 'M4 4h5v10a3 3 0 0 0 6 0V4h5v10a8 8 0 0 1-16 0zM4 9h5m6 0h5',
  coolant: 'M12 2v20M3 7l18 10M3 17 21 7M9 4l3 3 3-3M9 20l3-3 3 3',
  galvanic: 'M2 6h20v13H2zM6 3h3m6 0h3M5 12h5m-2-2v4m6-2h5',
  direct: 'M2 12h19M14 5l7 7-7 7M5 6v12',
  delay: 'M4 14a8 8 0 1 1 16 0 8 8 0 1 1-16 0M12 9v5l4 2M8 2h8m-4 0v4',
  twin: 'M2 12h4l5-6h10m-15 6 5 6h10M18 3l3 3-3 3m0 6 3 3-3 3',
  vent: 'M4 12h16v6H4zM7 8Q3 6 7 2m5 6Q8 6 12 2m5 6q-4-2 0-6M7 21h10',
  reverse: 'M3 8h18l-5-5m5 13H3l5 5M5 8l3-5m11 13-3 5',
};
function icon(part?: PartId) {
  const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg');
  const path = document.createElementNS(ns, 'path');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  path.setAttribute('d', part ? symbols[part] : 'M4 12h16M12 4v16');
  svg.append(path);
  return svg;
}
function action(key: string, text: string, run: () => void) {
  const b = control(text, run);
  b.dataset.rigAction = key;
  return b;
}

export class RiggingBench {
  private dialog = node('dialog');
  private nav = node('nav');
  private workspace = node('div', '', 'rig-workspace');
  private frames = node('div', '', 'rig-frames');
  private sockets = node('div', '', 'rig-sockets');
  private box = node('div', '', 'rig-toolbox');
  private items = node('div', '', 'rig-items');
  private info = node('div', '', 'rig-stats');
  private feedback = node('output', '', 'rig-feedback');
  private code = node('input');
  private save = action('save', t('保存配方'), () => this.store());
  private view = node('div', '', 'rig-library');
  private preview: RigPreview;
  private current: Page = 'shop';
  private frame = 0;
  private filter?: RigSlot;

  constructor(private ctl: RiggingController) {
    const d = this.dialog, head = node('div', '', 'rig-head'), stage = node('div', '', 'rig-stage');
    const gear = node('section', '', 'rig-equipped'), test = node('button', '试射');
    test.type = 'button';
    test.dataset.rigAction = 'test';
    this.preview = new RigPreview(test, () => this.visible && this.ctl.canBuild());
    const name = node('form', '', 'rig-name'), range = node('div', '', 'rig-range');
    this.preview.onTrial = rig => this.ctl.onTrial?.(this.frame, rig);
    this.code.id = 'rig-recipe-name';
    this.code.placeholder = t('配方名（可留空）');
    this.code.maxLength = 24;
    this.code.setAttribute('aria-label', t('个人配方名'));
    this.code.autocomplete = 'off';
    name.onsubmit = e => { e.preventDefault(); this.store(); };
    name.append(this.code, this.save);
    range.append(this.preview.measure, test);
    stage.append(this.info, this.preview.canvas, range, name);
    gear.append(this.frames, this.sockets);
    this.workspace.append(gear, this.box, stage);
    for (const page of (ctl.relics ? ['shop','relics','recipes','codex'] : ['shop','recipes','codex']) as Page[]) {
      this.nav.append(action(page, tabs[page], () => this.show(page)));
    }
    head.append(node('h2', t('炼金装配台')), this.nav, action('close', t('返回'), () => this.close()));
    d.id = 'rigging-bench';
    d.setAttribute('aria-label', t('炼金装配台'));
    d.append(head, this.workspace, this.view, this.feedback);
    d.oncancel = e => { e.preventDefault(); this.close(); };
    d.onclose = () => { if (!d.open) this.preview.stop(); };
    for (const key of ['keydown', 'keyup', 'click', 'pointerdown', 'pointerup']) {
      d.addEventListener(key, event => event.stopPropagation());
    }
    dismissOnBackdrop(d, () => this.close());
    document.body.append(d);
  }

  get visible() { return this.dialog.open; }
  open(frame = 0, codex = false, relics = false) {
    if (!codex && !this.ctl.canBuild()) return;
    this.frame = frame === 1 ? frame : 0;
    this.filter = undefined;
    this.code.value = '';
    if (!this.visible) this.dialog.showModal();
    this.show(codex ? 'codex' : relics ? 'relics' : 'shop');
  }
  close() {
    if (!this.visible) return;
    this.preview.stop();
    this.dialog.close();
    this.ctl.onClose();
  }

  private show(next: Page) {
    if (next !== 'codex' && !this.ctl.canBuild()) return;
    this.current = next;
    this.dialog.scrollTop = 0;
    this.view.scrollTop = 0;
    this.refresh();
  }
  refresh() {
    if (!this.visible) return;
    if (!this.ctl.canBuild()) this.current = 'codex';
    const page = this.current;
    this.dialog.dataset.page = page;
    for (const b of this.nav.querySelectorAll('button')) {
      b.setAttribute('aria-pressed', String(b.dataset.rigAction === page));
      b.disabled = b.dataset.rigAction !== 'codex' && !this.ctl.canBuild();
    }
    this.workspace.hidden = page !== 'shop';
    this.view.hidden = !this.workspace.hidden;
    this.feedback.textContent = '';
    this.view.replaceChildren();
    if (page === 'shop') this.mount();
    else {
      this.preview.stop();
      if (page === 'relics') this.ctl.relics?.(this.view);
      else if (page === 'recipes') this.recipeList();
      else this.codex();
    }
  }

  private mount() {
    const rig = this.ctl.equipped(this.frame);
    this.frames.replaceChildren();
    for (const [i, label] of [t('主框架'), t('备用框架')].entries()) {
      const b = control(label, () => {
        this.frame = i;
        this.filter = undefined;
        this.refresh();
      });
      b.dataset.frame = String(i);
      b.setAttribute('aria-pressed', String(this.frame === i));
      this.frames.append(b);
    }
    this.sockets.replaceChildren();
    for (const slot of SLOTS) {
      const id = rig[slot], row = node('div'), p = id && PARTS[id];
      const choose = control('', () => {
        this.filter = this.filter === slot ? undefined : slot;
        this.tools();
      });
      choose.dataset.slot = slot;
      choose.dataset.mounted = id ?? '';
      choose.append(icon(id), node('span', labels[slot]), node('strong', id ? caution(id) + term(p!.name) : t('空槽')));
      if (p) choose.title = term(p.hint);
      row.append(choose);
      if (id) {
        const b = action('unmount', '−', () => this.fit(slot, null));
        b.setAttribute('aria-label', t('卸下') + term(PARTS[id].name));
        row.append(b);
      }
      this.sockets.append(row);
    }
    this.tools();
    const data = rigStats(rig), tank = this.ctl.aliquot?.(this.frame) ?? 0;
    this.info.replaceChildren();
    if (readyRig(rig)) {
      const velocity = rig.CHASSIS === 'prism' || rig.CHASSIS === 'drill' ? t('射线') : short(data.speed);
      for (const [key, v] of [[t('耗能'), data.energy], [t('发热'), data.heat],
        [t('后坐'), short(data.recoil)], [t('弹速'), velocity]]) {
        const chip = node('span', key + ' ');
        chip.append(node('b', String(v)));
        this.info.append(chip);
      }
    } else this.info.append(node('span', t('空槽需补齐 · 选择右侧同类零件')));
    this.feedback.textContent = rig.PAYLOAD === 'oil'
      ? t('实存黑油 ') + tank + '/24' + t(' · 靠近油池可补给') :
      tank ? t('已灌装 ') + tank + t(' 格 · 用尽后可换仓') :
      data.danger ? '⚠ ' + (rig.CHASSIS === 'drill' ? t('钻束须按住 0.2 秒才破岩') : t('酸液会腐蚀岩壁')) :
      t('点零件装入对应槽位 · 试射不消耗局内资源');
    this.preview.set(rig, tank);
    this.save.disabled = !data.ready;
  }

  private tools() {
    for (const b of this.sockets.querySelectorAll<HTMLButtonElement>('button[data-slot]')) {
      b.setAttribute('aria-pressed', String(b.dataset.slot === this.filter));
    }
    const spares = this.ctl.parts().slice();
    for (const i of [0, 1]) {
      const rig = this.ctl.equipped(i);
      for (const slot of SLOTS) {
        const id = rig[slot];
        if (id && spares.includes(id)) spares.splice(spares.indexOf(id), 1);
      }
    }
    const heading = node('div', '', 'rig-box-title');
    heading.append(node('strong', t('零件工具箱 · ') + spares.length));
    if (this.filter) heading.append(action('all', t('全部'), () => { this.filter = undefined; this.tools(); }));
    this.items.replaceChildren();
    for (const id of new Set(spares)) {
      const part = PARTS[id];
      if (this.filter && this.filter !== part.slot) continue;
      const b = control('', () => this.fit(part.slot, id));
      b.dataset.part = id;
      b.dataset.kind = part.slot;
      const n = spares.filter(p => p === id).length, legend = caution(id) + term(part.name) + (n > 1 ? ' ×' + n : '');
      b.append(icon(id), node('strong', legend), node('small', term(part.hint)));
      b.title = t('耗能 ') + part.energy + t(' · 发热 ') + part.heat + t(' · 后坐 ') + part.recoil + t(' · 弹速 ') + part.speed;
      this.items.append(b);
    }
    if (!this.items.childElementCount) {
      this.items.append(node('p', this.filter ? t('没有空闲') + labels[this.filter] : t('收集据点、精英或密库掉落的零件')));
    }
    if (!this.filter && spares.length > 0 && spares.length <= 2) {
      const hint = node('div', '', 'rig-guide');
      hint.append(node('strong', t('野外可快换弹仓')), node('small', t('清理据点收集新零件，带进圣山永久登记。')));
      this.items.append(hint);
    }
    this.box.replaceChildren(heading, this.items);
  }

  private fit(slot: RigSlot, id: PartId | null) {
    if (!this.ctl.canBuild() || !this.ctl.change(this.frame, slot, id)) {
      this.feedback.textContent = t('暂时不能装配 · 请检查灌装余量和工坊范围');
      return;
    }
    this.filter = undefined;
    this.refresh();
    if (id) this.feedback.textContent = caution(id) + term(PARTS[id].name) + ' · ' + term(PARTS[id].hint);
  }

  private store() {
    if (!this.visible || this.current !== 'shop' || this.save.disabled || !this.ctl.canBuild()) return;
    const rig = this.ctl.equipped(this.frame);
    const name = this.code.value.trim() || rigLabel(rig, rigStats(rig).name) + ' · ' + term(PARTS[rig.COUPLER!].name);
    if (!this.ctl.save(this.frame, name)) {
      this.feedback.textContent = t('未能保存 · 请检查名称、配方数量或本地存储');
      return;
    }
    this.code.value = name;
    this.feedback.textContent = t('已保存「') + name + t('」 · 在配方页一键装配');
  }

  private recipeList() {
    const list = this.ctl.recipes(), other = this.ctl.equipped(1 - this.frame);
    const owned = this.ctl.parts(), label = this.frame === 0 ? t('主框架') : t('备用框架');
    this.view.append(node('h3', t('私人配方库 · ') + list.length + ' / 24'));
    if (!list.length) this.view.append(node('p', t('在改装页装齐零件，给喜欢的组合取个名字。')));
    for (const { name, rig } of list) {
      const parts = SLOTS.map(k => rig[k]!);
      const need = parts.filter(id => {
        const used = other[PARTS[id].slot] === id ? 1 : 0;
        return owned.filter(q => id === q).length <= used;
      });
      const row = node('div', '', 'rig-recipe'), text = node('div');
      const button = control(t('装入') + label, () => {
        if (this.ctl.canBuild() && this.ctl.apply(this.frame, name)) {
          this.filter = undefined;
          this.show('shop');
          this.feedback.textContent = t('已装配「') + name + t('」');
        } else this.feedback.textContent = t('未装配 · 请先用完已灌装的弹仓或收集缺少的零件');
      });
      button.dataset.apply = name;
      button.disabled = need.length !== 0;
      text.append(node('strong', name), node('small', parts.map(id => term(PARTS[id].name)).join(' / ')));
      if (need.length) text.append(node('em', t('待收集或卸下：') + need.map(id => term(PARTS[id].name)).join(t('、'))));
      row.append(text, button);
      this.view.append(row);
    }
    this.feedback.textContent = t('配方保存在本机 · 只记搭配，不复制零件');
  }

  private codex() {
    const grid = node('div', '', 'rig-codex'), parts = Object.values(CORE_PARTS);
    let known = 0;
    for (const part of parts) {
      const found = this.ctl.known(part.id);
      if (found) known++;
      const card = node('div');
      card.dataset.known = String(found);
      card.dataset.kind = part.slot;
      card.append(icon(part.id), node('strong', found ? term(part.name) : t('未登记 · ') + labels[part.slot]),
        node('small', found ? term(part.hint) : term(this.ctl.clue(part.id))));
      grid.append(card);
    }
    this.view.append(node('h3', t('零件图鉴 · ') + known + ' / ' + parts.length), grid);
    this.feedback.textContent = t('新零件带进圣山后永久登记，后续对局也可掉落');
  }
}
