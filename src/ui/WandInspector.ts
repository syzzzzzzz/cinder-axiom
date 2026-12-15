import { rigLabel } from '../i18n/rig';
import { t } from '../i18n/messages';
import { rigCharge, RIG_CAPACITY } from '../gameplay/RigEnergy';
import { artifactInscription } from '../lore/ArtifactInscription';
import { SPELL_METADATA } from '../gameplay/SpellMetadata';
import { castDelayTicks, wandSpread } from '../gameplay/WandCatalog';
import type { Wands } from '../gameplay/Wands';
import './wand-inspector.css';
export function node<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', cls = '') {
  const el = document.createElement(tag);
  el.textContent = text;
  el.className = cls;
  return el;
}
export function control(text: string, fn: () => void) {
  const b = node('button',text); b.type = 'button'; b.onclick = fn; return b;
}
export const STAGES = [t('触发'),t('载体'),t('增幅')] as const;
export class WandInspector {
  readonly box = node('section','','wi-pane');
  private title = node('strong');
  private stats = node('div','','wi-stats');
  private chain = node('div','','wi-chain');
  private detail = node('div','','wi-detail');
  private inscription = node('p','','wi-inscription');
  private buttons: HTMLButtonElement[] = [];
  private index = 1;
  private pinned = false;
  private hover = -1;
  private last = '';
  private rest = false;
  private enabled = false;
  private toggle = control(t('检视 [I]'),()=>{ this.pinned = !this.pinned; this.update(); });
  constructor(private w: Wands, slots: HTMLElement, console: HTMLElement) {
    this.box.id = 'wandInspector'; this.box.hidden = true;
    this.box.setAttribute('aria-label',t('法杖检视器'));
    this.box.addEventListener('dismiss-inspector', () => {
      this.pinned = false; this.hover = -1; this.update();
    });
    this.toggle.setAttribute('aria-controls',this.box.id);
    slots.after(this.toggle);
    console.append(this.box);
    this.box.append(this.title,this.stats,this.chain,this.detail,this.inscription);
    STAGES.forEach((label,i)=>{
      const b = control(label,()=>{ this.index=i; this.update(); });
      this.buttons.push(b); this.chain.append(b);
    });
    const focus = (target: EventTarget | null) => {
      if (!(target instanceof Element)) return;
      const i = Array.from(slots.children).indexOf(target.closest('button')!);
      this.hover = i >= 0 && this.w.slots[i] ? i : -1;
      this.update();
    };
    slots.addEventListener('pointerover',e=>focus(e.target));
    slots.addEventListener('focusin',e=>focus(e.target));
    const blur = (to: EventTarget | null) => {
      if (to instanceof Node && (this.box.contains(to) || slots.contains(to))) return;
      this.hover = -1; this.update();
    };
    slots.addEventListener('pointerleave',e=>blur(e.relatedTarget));
    this.box.addEventListener('pointerleave',e=>blur(e.relatedTarget));
    slots.addEventListener('focusout',e=>blur(e.relatedTarget));
    this.box.addEventListener('focusout',e=>blur(e.relatedTarget));
    window.addEventListener('keydown',e=>{
      if (this.enabled && !e.repeat && e.code === 'KeyI' && !e.ctrlKey && !e.metaKey && !e.altKey &&
        !(e.target instanceof Element && e.target.matches('input,textarea,select,[contenteditable=true]'))) {
        e.preventDefault(); this.toggle.click();
      }
    });
  }
  bind(w: Wands) { this.w = w; this.last = ''; this.update(); }
  visible(on: boolean) { this.enabled=on; if (!on) { this.hover=-1; this.pinned=false; } this.update(); }
  update(rest = this.rest) {
    this.rest=rest;
    this.box.dataset.pinned = String(this.pinned && !rest);
    this.box.hidden = !this.enabled || !(rest || this.pinned || this.hover >= 0);
    this.toggle.setAttribute('aria-expanded',String(!this.box.hidden));
    if (this.box.hidden) return;
    const i = this.hover < 0 ? this.w.selected : this.hover, s=this.w.slots[i];
    if (!s) return;
    this.title.textContent=t('法杖检视 · ')+rigLabel(s.rig, s.name);
    const charge=s.amplifier==='BLOOD' ? Math.ceil(s.rechargeTime/2) : s.rechargeTime;
    const energy = s.rig ? t('电容 ')+Math.floor(rigCharge(s))+'/'+RIG_CAPACITY+t(' · 热容 ')+Math.round(s.heat ?? 0)+'%' :
      t('法力 ')+Math.floor(s.mana)+'/'+s.manaMax+t(' · 回蓝 ')+s.manaRegen+t('/秒');
    const stats=energy+t(' · 间隔 ')+
      (castDelayTicks(s)/60).toFixed(2)+t(' 秒 · 充能 ')+(charge/60).toFixed(2)+t(' 秒 · 散射 ')+wandSpread(s)+'°';
    if (this.stats.textContent!==stats) this.stats.textContent=stats;
    const ids=[s.modifier,s.projectile,s.amplifier];
    const next=i===this.w.selected ? this.w.nextSlotIndex : 0;
    const key=[...ids,s.origin,this.index,next].join('|');
    if (this.last===key) return;
    this.last=key;
    const inscription=artifactInscription(s,ids[this.index]);
    this.inscription.textContent=inscription ?? '';
    this.inscription.hidden=!inscription;
    ids.forEach((id,n)=>{
      const b=this.buttons[n], d=SPELL_METADATA[id];
      b.textContent=(n+1)+' '+STAGES[n]+' · '+d.name.split(' · ')[0];
      b.dataset.next=String(n===next);
      b.setAttribute('aria-current',n===next?'step':'false');
      b.setAttribute('aria-pressed',String(this.index===n));
    });
    const m=SPELL_METADATA[ids[this.index]];
    const tags=node('div','','wi-tags');
    for (const tag of m.tags) tags.append(node('span',tag));
    this.detail.replaceChildren(node('strong',m.name),tags,node('p',m.summary),node('p',m.statsText.join(' · ')));
    if (m.tradeoff) this.detail.append(node('p',t('代价：')+m.tradeoff,'wi-loss'));
    this.detail.append(node('p',t('连招：')+m.comboTip,'wi-tip'));
  }
}
