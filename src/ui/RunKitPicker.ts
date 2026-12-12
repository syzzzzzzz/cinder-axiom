import type { StarterKitId } from '../game/GameTypes';
import { ELEMENT_IDS } from '../gameplay/ElementSpells';
import { PROJECTILE_NAMES } from '../gameplay/WandCatalog';
import { ARCHETYPES, ARCHETYPE_IDS, isArchetypeUnlocked } from '../progression/Archetypes';
import { ELEMENT_NAMES } from '../gameplay/AlchemyAnvil';
import { MODIFIER_NAMES } from '../gameplay/WandCatalog';
import { AMPS } from '../gameplay/WandChains';
import './run-kit.css';

export class RunKitPicker {
  private readonly dialog = document.createElement('dialog');
  private readonly payload = document.createElement('select');
  private cards: ((count:number,boss:boolean)=>void)[]=[];
  constructor(pick: (id: StarterKitId, payload?: string) => void, back: () => void) {
    const d = this.dialog;
    d.id = 'runKitPicker';
    d.setAttribute('aria-labelledby', 'starterTitle');
    const eyebrow = document.createElement('small');
    eyebrow.textContent = '地牢入口 · 起始双杖';
    const title = document.createElement('h2');
    title.id = 'starterTitle'; title.textContent = '选一套下潜工具';
    const intro = document.createElement('p');
    intro.textContent = '选两把配套法杖和一只元素瓶。新职业改变打法，不增加永久生命或伤害。';
    const choices = document.createElement('div');
    choices.className = 'starter-choices';
    for (const id of ARCHETYPE_IDS) {
      const def=ARCHETYPES[id], button=document.createElement('button'), title=document.createElement('strong');
      button.type='button'; button.dataset.starterKit=id; title.textContent=def.name; button.append(title);
      for(const [mod,p,amp] of def.chains) {
        const line=document.createElement('span');
        line.textContent=[mod==='NONE'?'':MODIFIER_NAMES[mod],PROJECTILE_NAMES[p],
          amp==='BALANCED'?'':AMPS[amp].split(' · ')[0]].filter(Boolean).join(' → ');
        button.append(line);
      }
      const text=document.createElement('small'); button.append(text);
      this.cards.push((count,boss)=>{
        button.disabled=!isArchetypeUnlocked(id,count,boss);
        text.textContent=button.disabled ? '需 '+def.count+' 条图鉴'+(id==='PRISM_ARCANIST'?'或击败炉心':'') :
          ELEMENT_NAMES[def.bottle]+'瓶 ×1 · '+def.hint;
      });
      button.onclick=()=>pick(id); choices.append(button);
    }
    const roll=document.createElement('button');
    roll.type='button';roll.dataset.starterKit='RANDOM';roll.textContent='随机双杖挑战 · 按种子混配';
    roll.onclick=()=>pick('RANDOM'); choices.append(roll);
    const old=document.createElement('details'), summary=document.createElement('summary');
    summary.textContent='经典双杖与自选元素'; old.append(summary);
    const legacy=document.createElement('div'); legacy.className='starter-choices'; old.append(legacy);
    const kits = [
      ['oil', '油匠', '铺油 → 余热点火', '能烧穿木料；余热会在身边留下火星。'],
      ['storm', '潮汐', '布水 → 连锁放电', '湿怪更容易被链电击中；高压后坐力也会推开你。'],
    ] as const;
    for (const [id, name, chain, detail] of kits) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.starterKit = id;
      const heading = document.createElement('strong');
      heading.textContent = name;
      const sequence = document.createElement('span');
      sequence.textContent = chain;
      const body = document.createElement('small');
      body.textContent = detail;
      button.append(heading, sequence, body);
      button.onclick = () => pick(id, this.payload.value || undefined);
      legacy.append(button);
    }
    const label = document.createElement('label');
    label.className = 'starter-alternative';
    label.textContent = '备选载体（替换第一把法杖）';
    this.payload.id = 'starterPayload';
    this.payload.add(new Option('保持原配装', ''));
    for (const id of ELEMENT_IDS) this.payload.add(new Option(PROJECTILE_NAMES[id], id));
    label.append(this.payload);
    const cancel = document.createElement('button');
    cancel.type = 'button'; cancel.className = 'starter-back'; cancel.textContent = '返回大厅';
    cancel.onclick = back;
    old.append(label); old.open=true;
    d.append(eyebrow, title, intro, choices, old, cancel);
    d.addEventListener('keydown', (event) => event.stopPropagation());
    d.addEventListener('cancel', (event) => { event.preventDefault(); back(); });
    document.body.append(d);
  }
  show(count=0,boss=false) {
    this.cards.forEach(update=>update(count,boss));
    this.payload.value = '';
    if (!this.dialog.open) this.dialog.showModal();
  }
  hide() { if (this.dialog.open) this.dialog.close(); }
}
