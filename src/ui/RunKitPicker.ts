import type { StarterKitId } from '../game/GameTypes';
import { ELEMENT_IDS } from '../gameplay/ElementSpells';
import { PROJECTILE_NAMES } from '../gameplay/WandCatalog';
import { ARCHETYPES, ARCHETYPE_IDS, isArchetypeUnlocked } from '../progression/Archetypes';
import { ELEMENT_NAMES } from '../gameplay/AlchemyAnvil';
import './run-kit.css';

function node<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', cls = '') {
  const el = document.createElement(tag);
  el.textContent = text; el.className = cls;
  return el;
}

export class RunKitPicker {
  private readonly dialog = document.createElement('dialog');
  private readonly recipe = document.createElement('select');
  private readonly more = document.createElement('details');
  private readonly cards: ((count: number, boss: boolean) => void)[] = [];
  constructor(pick: (id: StarterKitId, payload?: string) => void, back: () => void) {
    const d = this.dialog;
    d.id = 'runKitPicker';
    d.setAttribute('aria-labelledby', 'starterTitle');
    const title = node('h2', '带什么下潜？');
    title.id = 'starterTitle';
    const belt = node('div', '', 'starter-belt');
    belt.append(node('b', '1  火矢 · 点油打怪'), node('b', '2  光束 · 长按破岩'));
    const choices = node('div', '', 'starter-choices');
    function card(id: StarterKitId, name: string, note: string) {
      const button = node('button');
      button.type = 'button';
      button.dataset.starterKit = id;
      button.append(node('strong', name), node('small', note));
      return button;
    }
    const select = (id: StarterKitId) => pick(id, this.recipe.value || undefined);
    const oil = card('oil', '油匠', '带油瓶 · 泼油点火');
    const storm = card('storm', '潮汐', '带液氮 · 冻水架桥');
    oil.onclick = () => select('oil');
    storm.onclick = () => select('storm');
    choices.append(oil, storm);

    this.more.append(node('summary', '更多职业与圣山配方'));
    const extra = node('div', '', 'starter-choices');
    for (const id of ARCHETYPE_IDS) {
      const def = ARCHETYPES[id], button = card(id, def.name, '');
      const text = button.querySelector('small')!;
      this.cards.push((count, boss) => {
        button.disabled = !isArchetypeUnlocked(id, count, boss);
        text.textContent = button.disabled ? '需 ' + def.count + ' 条图鉴' +
          (id === 'PRISM_ARCANIST' ? '或击败炉心' : '') :
          ELEMENT_NAMES[def.bottle] + '瓶 · ' + PROJECTILE_NAMES[def.chains[1][1]] + '配方';
      });
      button.onclick = () => select(id);
      extra.append(button);
    }
    const roll = card('RANDOM', '随机职业', '按种子抽瓶和配方');
    roll.onclick = () => select('RANDOM');
    extra.append(roll);
    const label = node('label', '圣山备用法术（不换起始双杖）', 'starter-alternative');
    this.recipe.id = 'starterPayload';
    this.recipe.add(new Option('不带额外配方', ''));
    for (const id of ELEMENT_IDS) this.recipe.add(new Option(PROJECTILE_NAMES[id], id));
    label.append(this.recipe);
    this.more.append(extra, label);
    const cancel = node('button', '返回大厅', 'starter-back');
    cancel.type = 'button'; cancel.onclick = back;
    d.append(node('small', '熔序  /  地牢入口'), title, belt, choices, this.more, cancel);
    d.addEventListener('keydown', (event) => event.stopPropagation());
    d.addEventListener('cancel', (event) => { event.preventDefault(); back(); });
    document.body.append(d);
  }
  show(count = 0, boss = false) {
    this.cards.forEach(update => update(count, boss));
    this.recipe.value = '';
    this.more.open = false;
    if (!this.dialog.open) this.dialog.showModal();
    this.dialog.scrollTop = 0;
  }
  hide() { if (this.dialog.open) this.dialog.close(); }
}
