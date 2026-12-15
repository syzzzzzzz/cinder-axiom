import { affixMana } from '../gameplay/WandAffixes';
import { PROGRAM_CARDS, PROGRAM_LABELS, previewProgram } from '../gameplay/WandProgram';
import type { Wands } from '../gameplay/Wands';
import { control, node } from './WandInspector';

const first = ['ON_HIT', 'SPARK_BOLT', 'REVERSE', 'BRINE_ORB'];
export class WandProgramEditor {
  readonly box = node('details', '', 'wi-forge');
  private readonly cells = node('div', '', 'wi-stock');
  private readonly hint = node('p');
  private readonly apply = control('装入当前法杖', () => this.install());
  private readonly length = node('select');
  private readonly selects: HTMLSelectElement[] = [];
  private current = -1;
  constructor(private wands: () => Wands, private changed: () => void, private allowed = () => true) {
    this.box.id = 'wandProgramEditor';
    this.box.append(node('summary', '序列施法 · 4–6 格'));
    for (const n of [4, 5, 6]) this.length.append(new Option(n + ' 格', String(n)));
    this.length.setAttribute('aria-label', '序列格数');
    this.length.onchange = () => this.draw(this.cards(), Number(this.length.value));
    this.box.append(this.length, this.cells, this.hint, this.apply, control('恢复原装三槽', () => {
      if (!this.allowed()) return;
      this.wands().clearProgram(this.wands().selected);
      this.refresh(true);
      this.changed();
    }));
    this.box.ontoggle = () => { if (this.box.open) this.refresh(true); };
    this.hint.setAttribute('aria-live', 'polite');
  }
  show(visible: boolean) {
    this.box.hidden = !visible;
    if (visible && this.box.open) this.refresh();
  }
  refresh(force = false) {
    const w = this.wands(), i = w.selected;
    if (!force && this.current === i) return;
    this.current = i;
    const cards = w.slots[i]?.program ?? first;
    this.draw(cards, cards.length);
  }
  private remove() {
    this.selects.length = 0;
    this.cells.replaceChildren();
  }
  private draw(cards: readonly string[], count: number) {
    this.remove();
    this.length.value = String(count);
    for (let i = 0; i < count; i++) {
      const field = node('select');
      field.setAttribute('aria-label', '序列第 ' + (i + 1) + ' 格');
      for (const id of PROGRAM_CARDS) field.append(new Option(PROGRAM_LABELS[id], id));
      field.value = cards[i] ?? 'FLUX_PULSE';
      field.onchange = () => this.preview();
      this.selects.push(field);
      this.cells.append(field);
    }
    this.preview();
  }
  private cards() { return this.selects.map(s => s.value); }
  private preview() {
    const p = previewProgram(this.cards());
    this.apply.disabled = !p.ok;
    const cost = p.cost + affixMana(this.wands().slots[this.current]?.affix);
    this.hint.textContent = p.ok ? '整组预扣 ' + cost + ' 法力 · ' + p.actions + ' 动作' : p.reason;
  }
  private install() {
    const w = this.wands();
    if (this.allowed() && w.installProgram(w.selected, this.cards())) this.changed();
    this.preview();
  }
}
