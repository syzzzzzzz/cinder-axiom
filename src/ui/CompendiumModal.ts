import { interactiveKinds, speciesBook } from '../gameplay/enemies/BiomeInteractiveEnemies';
import { t, term } from '../i18n/messages';
import { renderChains } from './CompendiumChainView';
import { local } from '../lore/ClueChainRegistry';
import { CATEGORIES, COMPENDIUM, type Category, type Compendium, type Discovery } from '../progression/Compendium';
import { BIOMES, BIOME_IDS } from '../gameplay/Biomes';
import type { LoreArchive } from '../lore/LoreArchive';
import { COMPENDIUM_MARGINALIA, LANDMARK_PLAQUES } from '../lore/LoreData';
import { DiscoveryNotices, NOTICE_LIFETIME_MS } from '../progression/DiscoveryNotices';
import './compendium.css';

const marginalia:Readonly<Record<string,string>>=COMPENDIUM_MARGINALIA;
const glyphs={T:'♨',F:'≈',L:'✦',D:'⌂'};
function el<K extends keyof HTMLElementTagNameMap>(kind:K,text='',cls=''){
  const e=document.createElement(kind);e.textContent=text;e.className=cls;return e;
}
function button(label:string,action:()=>void) {
  const b=el('button',label);b.type='button';b.onclick=action;return b;
}
export class CompendiumModal {
  private dialog=el('dialog','','almanac');
  private head=el('h2','炼金图鉴');
  private progress=document.createElement('progress');
  private count=el('span');
  private tabs=el('div','','al-tabs');
  private rows=el('ol','','al-entries');
  private toast=el('aside','','al-toast');
  private active:Category|'enemies'|'plaques'|'chains'='T';
  private plaqueTab=button('',()=>{this.active='plaques';this.render();});
  private notices = new DiscoveryNotices();
  private timeout = 0;
  private anchors = new ResizeObserver(() => this.placeToast());
  private openedFrom:HTMLElement|null=null;
  constructor(private book:Compendium,private pluck:()=>void,private archive?:LoreArchive){
    this.dialog.id='compendiumModal';this.head.id='compendiumTitle';
    this.dialog.setAttribute('aria-labelledby',this.head.id);
    this.progress.max=COMPENDIUM.length;this.progress.setAttribute('aria-label','已发现词条');
    this.toast.id='discoveryToast';this.toast.hidden=true;
    this.toast.setAttribute('role','status');this.toast.setAttribute('aria-live','polite');
    const top=el('header'),track=el('div','','al-track');
    top.append(this.head,button('关闭 [J]',()=>this.close()));
    track.append(this.count,this.progress);
    this.tabs.setAttribute('aria-label','词条分类');
    for(const cat of Object.keys(CATEGORIES) as Category[]){
      const b=button(glyphs[cat]+' '+CATEGORIES[cat],()=>{this.active=cat;this.render();});
      b.dataset.category=cat;this.tabs.append(b);
    }
    const field=button(t('生态敌志'),()=>{this.active='enemies';this.render();});
    field.dataset.category='enemies';
    this.tabs.append(field);
    this.plaqueTab.dataset.category='plaques';
    this.tabs.append(this.plaqueTab);
    const investigation = button(local('调查线索', 'Clues'), () => { this.active = 'chains'; this.render(); });
    investigation.dataset.category = 'chains';
    this.tabs.append(investigation);
    this.dialog.append(top,track,this.tabs,this.rows);
    this.dialog.addEventListener('close', () => document.dispatchEvent(new Event('cinder:cast-entry')));
    archive?.subscribe(()=>{if(this.dialog.open)this.render();});
    document.body.append(this.dialog);
    (document.getElementById('stage') ?? document.body).append(this.toast);
    for(const id of ['hubRecommend','hubResume']){
      const anchor=document.getElementById(id);
      const open=button(t('炼金图鉴 (J)'),()=>this.open());open.dataset.openCompendium=id;
      if (id === 'hubResume') document.getElementById('pauseFieldTools')?.append(open);
      else anchor?.after(open);
    }
    this.markUnread();
    this.dialog.addEventListener('cancel',e=>{e.preventDefault();this.close();});
    this.dialog.addEventListener('click',e=>{if(e.target===this.dialog){
      const r=this.dialog.getBoundingClientRect();
      if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom) this.close();
    }});
    window.addEventListener('keydown',e=>{
      if(e.ctrlKey||e.metaKey||e.altKey) return;
      if(this.dialog.open){
        if(e.code==='Escape'||e.code==='KeyJ'){
          e.preventDefault();e.stopImmediatePropagation();if(!e.repeat)this.close();
        } else if(e.code!=='Tab'){
          // Allow the browser's native Enter/Space activation, not underlying game controls.
          e.stopImmediatePropagation();
        }
      } else if(e.code==='KeyJ'&&!e.repeat&&!(e.target instanceof Element&&
        e.target.matches('input,select,textarea,[contenteditable=true]'))){
        e.preventDefault();e.stopImmediatePropagation();this.open();
      }
    },true);
    book.subscribe(entry=>{
      if (this.dialog.open) this.render();
      else this.notify(entry);
    });
  }
  open(){
    if(this.dialog.open)return;
    this.dismiss();
    this.notices.acknowledge();
    this.markUnread();
    this.openedFrom=document.activeElement instanceof HTMLElement?document.activeElement:null;
    this.render();this.dialog.showModal();this.dialog.querySelector('button')?.focus();
  }
  close(){if(this.dialog.open){this.dialog.close();this.openedFrom?.focus({preventScroll:true});}}
  private markUnread() {
    for (const entry of document.querySelectorAll('[data-open-compendium]')) {
      entry.toggleAttribute('data-unread', this.notices.unread);
      entry.setAttribute('aria-label', this.notices.unread ? '炼金图鉴，未读发现' : '炼金图鉴');
    }
  }
  private dismiss() {
    clearTimeout(this.timeout);
    this.anchors.disconnect();
    this.toast.hidden = true;
    this.toast.textContent = '';
  }
  private placeToast() {
    if (this.toast.hidden) return;
    this.toast.style.removeProperty('--al-shift');
    const r = this.toast.getBoundingClientRect();
    let y = r.top;
    const occupied = document.querySelectorAll('#wizardHUD,#tacticalMapDock,#onboarding,#dungeonBar');
    const boxes = Array.from(occupied, n => n.getBoundingClientRect()).sort((a, b) => a.top - b.top);
    for (const box of boxes) {
      if (box.width && box.height && r.left < box.right + 4 && box.left < r.right + 4 &&
          y < box.bottom + 4 && box.top < y + r.height + 4) y = box.bottom + 4;
    }
    this.toast.style.setProperty('--al-shift', Math.ceil(y - r.top) + 'px');
  }
  private notify(entry: Discovery) {
    const compact = document.querySelector('#touch-controls[data-mode=play][data-compact=true]');
    const highPriority = document.querySelector('#mobileDepthCue:not([hidden]),#onboarding:not([hidden])');
    const topBusy = Boolean(compact && highPriority);
    if (!this.notices.offer(Date.now(), this.toast.hidden && !document.hidden && !topBusy)) {
      this.markUnread();
      return;
    }
    this.toast.textContent = entry.name;
    this.toast.hidden = false;
    for (const node of document.querySelectorAll('#wizardHUD,#tacticalMapDock,#onboarding,#dungeonBar,#stage')) {
      this.anchors.observe(node);
    }
    this.placeToast();
    this.pluck();
    this.timeout = window.setTimeout(() => this.dismiss(), NOTICE_LIFETIME_MS);
  }
  private render(){
    this.plaqueTab.textContent='地层残碑 '+(this.archive?.count??0)+' / '+BIOME_IDS.length;
    this.progress.value=this.book.count;
    this.count.textContent='已解锁 '+this.book.count+' / '+COMPENDIUM.length;
    for(const b of this.tabs.querySelectorAll('button'))
      b.setAttribute('aria-pressed',String(b.dataset.category===this.active));
    this.rows.replaceChildren();
    this.dialog.toggleAttribute('data-investigating', this.active === 'chains');
    this.dialog.querySelector('.clue-sheet')?.remove();
    if (this.active === 'chains') {
      const fragment = el('div');
      renderChains(fragment);
      this.dialog.append(...fragment.children);
      return;
    }
    if(this.active==='enemies'){
      for(const id of interactiveKinds){
        const species=speciesBook[id],row=el('li');
        row.dataset.species=id;
        row.append(el('h3',term(species.name)),el('p',term(species.weakness)));
        this.rows.append(row);
      }
      return;
    }
    if(this.active==='plaques'){
      for(const biome of BIOME_IDS){
        const found=this.archive?.has(biome)??false, row=el('li');
        row.dataset.plaque=biome;row.dataset.found=String(found);
        row.append(el('small',BIOMES[biome].name));
        if(found){
          const inscription=LANDMARK_PLAQUES[biome];
          row.append(el('h3',inscription.title),el('p',inscription.body,'al-inscription'));
        }else row.append(el('p','尚未抄录'));
        this.rows.append(row);
      }
      return;
    }
    for(const e of COMPENDIUM){
      if(e.category!==this.active)continue;
      const row=el('li'),found=this.book.has(e.id);row.dataset.entry=e.id;row.dataset.found=String(found);
      row.append(el('small',e.id+' · '+(found?'已发现':'待发现')));
      if(found){
        const facts=el('div'),note=el('aside','','al-marginalia'),columns=el('div','','al-columns');
        facts.append(el('p','原理：'+e.principle),el('p','技巧：'+e.tip));
        note.append(el('small','司炉手札批注'),el('p',marginalia[e.id]));
        columns.append(facts,note);row.append(el('h3',e.name),columns);
      }
      else row.append(el('p','实验线索：'+e.clue));
      this.rows.append(row);
    }
  }
}
