import { DEPTH_PACT_DEPTH, DEPTH_PACTS, MUTATOR_NAMES, type MutatorId } from '../gameplay/Mutators';
import { pactLimit } from '../gameplay/PactProgression';
import type { RoguelikeRun } from '../gameplay/RoguelikeRun';
import { t, term } from '../i18n/messages';
import { control, node } from './WandInspector';

import { abyssBriefs } from '../i18n/Abyss';
const briefs: Record<MutatorId, string> = {
  ...abyssBriefs,
  ACID_DRIP: t('顶缝周期滴酸'),
  VOLATILE_PRESSURE: t('扩大爆炸和冲击'),
  PERPETUAL_DARKNESS: t('灯熄后视野缩小'),
  CRUDE_SURGE: t('水池变油，火势蔓延'),
  SUBZERO_FREEZE: t('静水表面结冰'),
  OVERCHARGED_GRID: t('金属定时放电'),
};

export class DepthPactOffer {
  readonly root = node('div');
  private readonly title = node('strong');
  private readonly cards = node('div', '', 'reward-grid');
  private key = '';

  constructor() {
    this.root.id = 'depthPacts';
    this.root.hidden = true;
    this.root.setAttribute('role', 'group');
    this.root.append(this.title, this.cards);
  }

  update(r: RoguelikeRun, refresh: () => void) {
    const offers = r.pactOffers;
    this.root.hidden = !offers.length;
    if (!offers.length) { this.key = ''; return; }
    const { depth, mutatorIds } = r.nextPlan();
    const first = depth === DEPTH_PACT_DEPTH, dual = pactLimit(depth) === 2;
    const label = first ? t('二层契约') : 'Depth ' + depth + t(' · 契约');
    this.root.setAttribute('aria-label', label);
    this.title.textContent = first ? t('二层契约 · 选一项或跳过，只影响下一层') :
      label + (dual ? ' ' + mutatorIds.length + t('/2 · 再点取消，满额替换最早一项') :
        depth === 5 ? t(' · 仅下深渊生效，可跳过') : t(' · 选一项或跳过，仅本层生效'));
    const key = depth + ':' + offers.join(',');
    if (this.key !== key) {
      this.key = key;
      this.cards.replaceChildren();
      for (const id of [...offers, null]) {
        const b = control('', () => { if (r.choosePact(id)) refresh(); });
        b.dataset.pact = id ?? 'skip';
        const name = id ? term(MUTATOR_NAMES[id]) : t('跳过契约');
        const hint = first && DEPTH_PACTS.find(p => p.id === id);
        const brief = hint ? term(hint.brief) : id ? briefs[id] : t('下一层保持无异变。');
        b.append(node('b', name), node('span', brief));
        this.cards.append(b);
      }
    }
    for (const button of this.cards.querySelectorAll('button')) {
      const selected = mutatorIds.length ? mutatorIds.some(id => button.dataset.pact === id) :
        button.dataset.pact === 'skip';
      button.setAttribute('aria-pressed', String(selected));
    }
  }
}
