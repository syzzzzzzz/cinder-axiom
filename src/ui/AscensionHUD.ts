import { cardCopy, cardFitLabel } from '../i18n/AscensionCards';
import { ascensionFit } from '../gameplay/AscensionFit';
import { t } from '../i18n/messages';
import { ascensionCard, ESSENCE_CAP, takeAscension } from '../gameplay/Ascension';
import type { DungeonLab } from '../gameplay/DungeonLab';
import { node } from './WandInspector';
import './ascension.css';

const marks: Record<string, string> = {
  double: '⇈', pyre: '✺', slick: '≋', circuit: 'ϟ', hammer: '❯', rapid: '»',
  pierce: '↠', tar: '≋', siphon: '✧', mint: '⊙', reload: '↻', heal: '+', 'portable-welder': '⚒',
};
export class AscensionHUD {
  private readonly bar = node('div', '', 'stat');
  private readonly meter = node('meter');
  private readonly count = node('output');
  private readonly dialog = node('dialog');
  private readonly row = node('div');
  private lab?: DungeonLab;

  constructor(private stop: () => void, private resume: () => void) {
    this.bar.id = 'essence-bar';
    this.bar.hidden = true;
    this.meter.max = ESSENCE_CAP;
    this.meter.setAttribute('aria-label', t('炼金精粹'));
    this.bar.append(node('span', t('升华')), this.meter, this.count);
    document.getElementById('playerHp')!.closest('.stat')!.after(this.bar);
    const dialog = this.dialog;
    dialog.id = 'ascension-choice';
    dialog.setAttribute('aria-label', t('炼金升华 · 三选一'));
    dialog.oncancel = e => e.preventDefault();
    dialog.append(node('small', t('精粹已满　 /　 战斗暂停')), node('h2', t('炼金升华')), this.row,
      node('p', t('点击或按 1 / 2 / 3 选择一项，立即生效')));
    document.body.append(dialog);
    // Only register a capturing listener for the lifetime of this choice, before normal wand keys.
    dialog.addEventListener('close', () => {
      if (!dialog.open) window.removeEventListener('keydown', this.keys, true);
    });
  }

  private keys = (e: KeyboardEvent) => {
    if (!this.dialog.open || e.ctrlKey || e.altKey || e.metaKey) return;
    e.stopImmediatePropagation();
    if (e.repeat || e.isComposing) { e.preventDefault(); return; }
    if (!/^[123]$/.test(e.key)) return;
    e.preventDefault();
    this.pick(Number(e.key) - 1);
  };

  private pick(index: number) {
    if (!this.lab || !this.dialog.open || !takeAscension(this.lab, index)) return;
    this.dialog.close();
    this.stop();
    this.resume();
  }

  hide() {
    this.lab = undefined;
    this.bar.hidden = true;
    if (this.dialog.open) this.dialog.close();
  }

  update(d: DungeonLab) {
    if (this.lab !== d) this.hide();
    this.lab = d;
    const { ascension: a, state } = d.run;
    this.bar.hidden = state !== 'playing' && state !== 'ascend';
    if (this.bar.dataset.charge !== String(a.charge)) {
      this.bar.dataset.charge = String(a.charge);
      this.meter.value = a.charge;
      this.count.textContent = Math.min(a.charge, ESSENCE_CAP) + '/' + ESSENCE_CAP;
    }
    if (state !== 'ascend') {
      if (this.dialog.open) this.dialog.close();
      return;
    }
    if (this.dialog.open) return;
    this.stop();
    this.row.replaceChildren();
    a.offers.forEach((id, i) => {
      const item = ascensionCard(id), button = node('button');
      button.type = 'button';
      button.dataset.power = id;
      const glyph = node('b', marks[id]);
      glyph.setAttribute('aria-hidden', 'true');
      const tier = id === 'portable-welder' ? t('传说') : '0' + (i + 1);
      const fit = ascensionFit(id, d.wizard.wands.slots, d.wizard.wands.selected);
      button.dataset.fit = fit.scope;
      const [title, description] = cardCopy(item);
      button.append(node('small', tier + ' · ' + cardFitLabel(fit)), glyph, node('strong', title),
        node('span', description));
      button.onclick = () => this.pick(i);
      this.row.append(button);
    });
    this.dialog.showModal();
    window.addEventListener('keydown', this.keys, true);
  }
}
