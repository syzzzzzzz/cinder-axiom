import { t, term } from '../i18n/messages';
import { APPRENTICE_WAND, BELT_SIZE, wandLabel } from '../gameplay/WandBelt';
import { artifactInscription } from '../lore/ArtifactInscription';
import { SPELL_METADATA } from '../gameplay/SpellMetadata';
import { ELEMENT_NAMES } from '../gameplay/AlchemyAnvil';
import { castDelayTicks, spells, wandSpread, type WandSlot } from '../gameplay/WandCatalog';
import { originalPlan } from '../gameplay/WandRoute';
import { AFFIX_NAMES } from '../gameplay/WandAffixes';
import { partTint, type GroundGear } from '../gameplay/GroundGear';
import { ALL_PARTS as PARTS } from '../gameplay/ModularWeapons';
import { node } from './WandInspector';

const metrics = (w: WandSlot) => [
  ['回蓝/秒',w.manaRegen,1],['间隔/秒',castDelayTicks(w)/60,-1],['基础直伤',spells[w.projectile][1],1],
  ['充能/秒',(w.amplifier==='BLOOD'?Math.ceil(w.rechargeTime/2):w.rechargeTime)/60,-1],
  ['散射/度',wandSpread(w),-1],['基础耗魔',spells[w.projectile][0],-1],
] as const;
export class GearComparison {
  readonly box=node('section','','wi-compare');
  private key='';
  constructor(mount:HTMLElement) { this.box.id='gearComparison'; this.box.hidden=true; mount.append(this.box); }
  private beam(item: WandSlot, w: WandSlot, slots: number) {
    this.box.dataset.beacon = item.rarity ?? 'common';
    const grade = item.rarity === 'rare' ? '#ffdb82' : item.rarity === 'uncommon' ? '#94d6ff' : '#f1f6ff';
    this.box.style.setProperty('--grade', grade);
    const row = node('p');
    const stat = (label: string, gain: number) =>
      node('span', label + (gain > 0 ? '▲' : gain < 0 ? '▼' : '＝'), gain > 0 ? 'wi-gain' : gain < 0 ? 'wi-loss' : '');
    row.append(stat('回蓝', item.manaRegen - w.manaRegen),
      stat('射速', castDelayTicks(w) - castDelayTicks(item)), stat('法力', item.manaMax - w.manaMax));
    const action = slots < BELT_SIZE ? '拾取至空槽 ' + (slots + 1) : w.rig ? '换上遗物 · 保留当前框架' : '替换手中法杖';
    const apprentice = item.name === APPRENTICE_WAND;
    const plan = originalPlan(item);
    const name = apprentice || plan ? term(item.name) : item.affix ? AFFIX_NAMES[item.affix] : wandLabel(item);
    if (plan) {
      const unmodified = item.program?.join() === plan.program.join();
      row.replaceChildren(node('span', unmodified ? term(plan.hint) : AFFIX_NAMES[plan.affix]));
    }
    if (apprentice) row.replaceChildren(node('span', t('去安全工坊装入法术序列')));
    this.box.replaceChildren(node('strong', name), row, node('div', '[E] ' + action, 'wi-tip'));
  }
  update(q: GroundGear | undefined, w: WandSlot, gold: number, slots: number) {
    this.box.hidden=!q;
    if (q) {
      this.box.dataset.x = String(q.x);
      this.box.dataset.y = String(q.y - 10);
    }
    if (q?.part) {
      const part = PARTS[q.part], key = 'part:' + q.part;
      if (key !== this.key) {
        this.box.dataset.beacon = 'part';
        this.box.style.setProperty('--grade', partTint[part.slot]);
        const rule = part.slot === 'PAYLOAD' ? '野外可快换 · 交互拾取' : '工坊可装配 · 交互拾取';
        this.box.replaceChildren(node('strong', part.name), node('p', part.hint), node('small', rule));
        this.key = key;
      }
      return;
    }
    if (q?.beacon && q.wand) {
      const key = ['beam', q.wand.name, q.wand.program, w.name, slots, w.manaMax, w.manaRegen,
        castDelayTicks(w)].join();
      if (key !== this.key) this.beam(q.wand, w, slots);
      this.key = key;
      return;
    }
    if (this.box.dataset.beacon) {
      delete this.box.dataset.beacon;
    }
    if (!q) {this.key='';return;}
    const t=q.wand ?? {...w,projectile:q.spell??w.projectile};
    const inscription=q.wand ? artifactInscription(q.wand) : artifactInscription({projectile:q.spell});
    const key=[inscription,w.name,w.projectile,t.name,t.projectile,q.kind,q.bottle,gold,
      ...metrics(w).flat(),...metrics(t).flat()].join();
    if (key===this.key) return;
    this.key=key;
    const left=node('div'),right=node('div'),cols=node('div','','wi-cols');
    left.append(node('strong','当前装备 · '+w.name),node('p',SPELL_METADATA[w.projectile].name));
    const name=q.bottle ? ELEMENT_NAMES[q.bottle]+'元素瓶' : q.wand?.name ?? SPELL_METADATA[t.projectile].name+'卷轴';
    right.append(node('strong','目标拾取 · '+name));
    if (q.bottle) right.append(node('p','在铁砧灌注 · 生效 5 次施法','wi-tip'));
    else {
      const old=metrics(w), fresh=metrics(t);
      fresh.forEach(([label,value,direction],i)=>{
        left.append(node('p',label+' '+Number(old[i][1].toFixed(2))));
        const gain=(value-old[i][1])*direction;
        right.append(node('p',label+' '+Number(value.toFixed(2))+(gain>0?' ▲':gain<0?' ▼':' ＝'),
          gain>0?'wi-gain':gain<0?'wi-loss':''));
      });
      if(q.spell) right.append(node('p',SPELL_METADATA[q.spell].summary));
    }
    cols.append(left,right);
    const action = q.kind !== 'wand' ? '收入背包' : slots < BELT_SIZE ? '拾取至空槽 ' + (slots + 1) :
      w.rig ? '换上遗物 · 保留当前框架' : '替换当前法杖';
    const hint=q.price>gold?'金币不足 · 需要 '+q.price+' 金':'[E] '+action+(q.price?' · '+q.price+' 金':'');
    const brief = node('div', '', 'wi-brief');
    const desc = q.bottle ? '铁砧灌注 · 5 次施法' : SPELL_METADATA[t.projectile].summary;
    brief.append(node('strong', name), node('p', desc));
    this.box.replaceChildren(brief,cols,node('strong',hint,q.price>gold?'wi-loss':'wi-tip'));
    if (inscription) this.box.append(node('p',inscription,'wi-inscription'));
  }
}
