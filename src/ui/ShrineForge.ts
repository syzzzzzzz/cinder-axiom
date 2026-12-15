import { ALL_PARTS as PARTS } from '../gameplay/ModularWeapons';
import { BOTTLES, ELEMENT_NAMES, type Socket } from '../gameplay/AlchemyAnvil';
import type { DungeonLab } from '../gameplay/DungeonLab';
import { PROJECTILE_NAMES } from '../gameplay/Wands';
import { STAGES, control, node } from './WandInspector';

export class ShrineForge {
  readonly box=node('section','','wi-forge');
  private track=node('div','','wi-track');
  private mark=node('i');
  private action=node('div');
  private heading=node('strong','圣山工坊');
  private opened=false;
  private readonly receipt = node('p', '', 'wi-tip');
  constructor(private lab:DungeonLab, mount:HTMLElement, private sync:()=>void) {
    this.box.hidden=true; this.box.id='shrineForge';
    this.receipt.setAttribute('role', 'status');
    this.track.append(this.mark);
    this.box.append(this.heading,this.track,control('← 铁砧',()=>this.move(-72)),
      control('商人 →',()=>this.move(72)),this.action);
    mount.before(this.box);
    window.addEventListener('keydown',e=>{
      if (this.box.hidden || this.box.closest('details:not([open])') || this.lab.run.state!=='rest' ||
        e.ctrlKey || e.metaKey || e.altKey ||
        (e.target instanceof Element && e.target.matches('input,textarea,select,[contenteditable=true]'))) return;
      const dir=['ArrowLeft','KeyA'].includes(e.code)?-1:['ArrowRight','KeyD'].includes(e.code)?1:0;
      if(dir) {e.preventDefault();this.move(this.lab.gear.restX+dir*12);}
      else if(e.code==='KeyE' && !e.repeat) {
        e.preventDefault(); e.stopImmediatePropagation(); this.interact();
      }
    },true);
  }
  bind(lab: DungeonLab) { this.lab = lab; this.opened = false; }
  show(on:boolean) {
    const entering=this.box.hidden && on;
    this.box.hidden=!on;
    if (!on || entering) {
      this.opened = false;
      this.receipt.textContent = '';
    }
    if(on) this.draw();
  }
  private move(x:number) {
    this.lab.gear.restX=Math.max(-95,Math.min(95,x));
    if(Math.abs(x+72)>=28) {this.opened=false;this.lab.run.anvil.cancel();}
    this.draw();
  }
  private interact() {
    if(Math.abs(this.lab.gear.restX+72)<28) this.opened=!this.opened;
    else if(this.lab.gear.collect()) this.sync();
    this.draw();
  }
  private draw() {
    const {run,gear,wizard}=this.lab, a=run.anvil, w=wizard.wands;
    this.mark.style.left=(50+gear.restX/2)+'%';
    this.action.replaceChildren();
    if(Math.abs(gear.restX+72)>=28) {
      if (!gear.atMarket) {
        this.action.append(node('p', '点商人购买补给，点铁砧重铸或灌注。'));
        return;
      }
      this.action.append(node('p', '可用 ' + run.gold + ' 金 · 购物不影响免费奖励'), this.receipt);
      const shelf = node('div', '', 'wi-stock');
      const offers = gear.market.filter(q => gear.isAvailable(q));
      for (const q of offers) {
        const item = q.part ? PARTS[q.part].name : q.wand ? q.wand.name + ' · 法力 ' + q.wand.manaMax
          : q.bottle ? ELEMENT_NAMES[q.bottle] + ' · 灌注瓶'
          : q.spell ? '卷轴 · ' + PROJECTILE_NAMES[q.spell] : '补给';
        const b = control(item + ' · ' + q.price + ' 金', () => {
          if (!gear.buy(q)) return;
          this.receipt.textContent = '已购买 · ' + item + '（−' + q.price + ' 金）';
          this.sync();
          this.draw();
        });
        b.disabled = run.gold < q.price;
        shelf.append(b);
      }
      this.action.append(offers.length ? shelf : node('p', '这一层的货已售完。'));
      return;
    }
    this.action.append(control('[E] '+(this.opened?'收起':'打开')+'炼金铁砧',()=>this.interact()));
    if(!this.opened) return;
    this.action.append(node('p','槽位重铸 · '+a.cost(run.floor)+' 金 · 本次剩余 '+(2-a.used)+' 次'));
    STAGES.forEach((label,i)=>{
      const b=control('预览'+label,()=>{a.quote(run,w,i as Socket);this.draw();});b.disabled=a.used>=2;
      this.action.append(b);
    });
    if(a.preview) {
      this.action.append(node('p','预览：'+a.preview.title));
      const yes=control('确认并支付 '+a.preview.cost+' 金',()=>{a.commit(run,w);this.sync();this.draw();});
      yes.disabled=run.gold<a.preview.cost;
      this.action.append(yes,control('放弃',()=>{a.cancel();this.draw();}));
    }
    this.action.append(node('p','元素瓶灌注 · 附加到下 5 次施法'));
    BOTTLES.forEach(id=>{
      const b=control(ELEMENT_NAMES[id]+' ×'+a.bottles[id],()=>{a.infuse(run,w,id);this.sync();this.draw();});
      b.disabled=a.bottles[id]<=0;this.action.append(b);
    });
  }
}
