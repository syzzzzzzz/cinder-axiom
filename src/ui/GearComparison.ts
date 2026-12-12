import { artifactInscription } from '../lore/ArtifactInscription';
import { SPELL_METADATA } from '../gameplay/SpellMetadata';
import { ELEMENT_NAMES } from '../gameplay/AlchemyAnvil';
import { castDelayTicks, spells, wandSpread, type WandSlot } from '../gameplay/WandCatalog';
import type { GroundGear } from '../gameplay/GroundGear';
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
  update(q:GroundGear|undefined,w:WandSlot,gold:number) {
    this.box.hidden=!q;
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
    const action=q.kind==='wand'?'替换当前法杖':'收入背包';
    const hint=q.price>gold?'金币不足 · 需要 '+q.price+' 金':'[E] '+action+(q.price?' · '+q.price+' 金':'');
    this.box.replaceChildren(cols,node('strong',hint,q.price>gold?'wi-loss':'wi-tip'));
    if (inscription) this.box.append(node('p',inscription,'wi-inscription'));
  }
}
