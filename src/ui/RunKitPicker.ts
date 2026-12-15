import { t, term } from '../i18n/messages';
import type { StarterKitId } from '../game/GameTypes';
import { ELEMENT_IDS } from '../gameplay/ElementSpells';
import { PROJECTILE_NAMES } from '../gameplay/WandCatalog';
import { ARCHETYPES, ARCHETYPE_IDS, isArchetypeUnlocked } from '../progression/Archetypes';
import './run-kit.css';

function node<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', cls = '') {
  const el = document.createElement(tag);
  el.textContent = text; el.className = cls;
  return el;
}

const symbols: Record<StarterKitId,string> = {
  oil: 'M14 2C13 8 6 11 6 17a8 8 0 0 0 16 0c0-5-5-10-8-15Z',
  storm: 'M15 2 6 17h7l-2 9 11-16h-8Z',
  RANDOM: 'M5 5h18v18H5Zm6 6h.1m6 6h.1m0-6h.1m-6 6h.1',
  DEMOLITIONIST: 'M5 16 14 7l7 7-9 9-4-4m6-12 2-4 9 9-4 2',
  CRYO_ARCHITECT: 'M14 2v24M4 8l20 12M4 20 24 8m-13-3 3 3 3-3',
  BACKDRAFT_PYRO: 'M11 25C3 21 6 16 10 12c-1 4 3 3 3-1l2-8c3 5 8 10 8 16 0 4-3 6-6 7',
  PRISM_ARCANIST: 'M14 4 22 13 14 24 6 13Zm0 0v20M6 13h16',
};
const descriptions = {
  DEMOLITIONIST: t('长按破岩牵引铁屑'), CRYO_ARCHITECT: t('喷凝胶冻结浅水'),
  BACKDRAFT_PYRO: t('臼炮铺油延时点燃'), PRISM_ARCANIST: t('棱光分束涡流加热'),
};

export class RunKitPicker {
  private readonly dialog = document.createElement('dialog');
  private readonly recipe = document.createElement('select');
  private readonly more = document.createElement('details');
  private readonly choices = node('div', '', 'starter-choices');
  private readonly groups = [node('div', '', 'starter-choices'), node('div', '', 'starter-choices')];
  private readonly page = node('button');
  private second = false;
  private readonly cards: ((count: number, boss: boolean) => void)[] = [];

  constructor(pick: (id: StarterKitId, payload?: string) => void, back: () => void) {
    const d = this.dialog;
    d.id = 'runKitPicker';
    d.setAttribute('aria-labelledby', 'starterTitle');
    const title = node('h2', t('带什么下潜？'));
    title.id = 'starterTitle';
    const card = (id: StarterKitId, title: string, note: string) => {
      const button = node('button');
      button.type = 'button';
      button.dataset.starterKit = id;
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      const path = document.createElementNS(svg.namespaceURI!, 'path');
      svg.setAttribute('viewBox', '0 0 28 28');
      svg.setAttribute('aria-hidden', 'true');
      path.setAttribute('d', symbols[id]);
      svg.append(path);
      button.append(svg, node('strong', title), node('small', note));
      button.onclick = () => pick(id, this.recipe.value || undefined);
      return button;
    };
    this.choices.append(card('oil', t('油匠'), t('带油瓶泼油点火')), card('storm', t('潮汐'), t('带液氮冻水架桥')),
      card('RANDOM', t('随机职业'), t('种子决定主手配装')));
    this.more.append(node('summary', t('选择特色职业')));
    ARCHETYPE_IDS.forEach((id, i) => {
      const def = ARCHETYPES[id], button = card(id, term(def.name), descriptions[id]);
      this.cards.push((count, boss) => {
        button.disabled = !isArchetypeUnlocked(id, count, boss);
        button.title = button.disabled ? t('需解锁 ') + def.count + t(' 条图鉴') +
          (id === 'PRISM_ARCANIST' ? t('或击败炉心') : '') : def.hint;
      });
      this.groups[i >> 1].append(button);
    });
    this.more.id = 'starterCareers';
    this.more.ontoggle = () => this.selectPage(false);
    this.page.id = 'starterNext';
    this.page.type = 'button';
    this.page.onclick = () => this.selectPage(!this.second);
    this.more.append(...this.groups, this.page);
    const label = node('label', t('额外配方'), 'starter-alternative');
    this.recipe.id = 'starterPayload';
    this.recipe.add(new Option(t('不带额外配方'), ''));
    for (const id of ELEMENT_IDS) this.recipe.add(new Option(term(PROJECTILE_NAMES[id]), id));
    label.append(this.recipe);
    const cancel = node('button', t('返回'), 'starter-back');
    cancel.type = 'button'; cancel.onclick = back;
    d.append(title, this.choices, this.more, label, cancel);
    d.addEventListener('keydown', event => event.stopPropagation());
    d.addEventListener('cancel', event => { event.preventDefault(); back(); });
    document.body.append(d);
  }
  private selectPage(second: boolean) {
    this.second = second;
    this.choices.hidden = this.more.open;
    this.groups[0].hidden = second;
    this.groups[1].hidden = !second;
    this.page.textContent = second ? t('上一组职业') : t('下一组职业');
  }
  show(count = 0, boss = false) {
    this.cards.forEach(update => update(count, boss));
    this.recipe.value = '';
    this.more.open = false;
    this.selectPage(false);
    if (!this.dialog.open) this.dialog.showModal();
    this.dialog.scrollTop = 0;
  }
  hide() { if (this.dialog.open) this.dialog.close(); }
}
