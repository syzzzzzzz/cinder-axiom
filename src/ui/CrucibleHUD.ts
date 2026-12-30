import { line } from '../i18n/Expedition';
import { term } from '../i18n/messages';
import { node } from './WandInspector';
import './crucible-hud.css';
interface CoreState {
  hp:number; maxHp:number; shellHp:number; shellMax:number; phase:number; phaseText:string;
  stunTicks:number; overloadTicks:number; telegraphTicks:number; dead:boolean; falling:boolean;
  name?: string; hint?: string; encounter?: 'faraday';
  anchors:readonly {broken:boolean}[];
}
const tips = [
  '', '观察廊有免费补给；击破头顶水槽或液氮槽的薄闸，使护壳急冷。',
  '炉心裸露。酸液、铝热或光束均可破坏承重铁链。',
  '辐射增强，小心两侧援军。沿湿地放电，或以棱镜绕过掩体。',
];
function gauge(title:string,id:string) {
  const wrap=node('div','','cr-gauge'), label=node('span',title), meter=document.createElement('progress');
  meter.id=id; meter.setAttribute('aria-label',title);
  const value=node('output');
  wrap.append(label,meter,value);
  return {wrap,rename(name:string) {
    if (name === label.textContent) return;
    label.textContent=name; meter.setAttribute('aria-label',name);
  }, update(v:number,max:number) {
    const n=Math.max(0,Math.min(max,v));
    if(meter.max!==max) meter.max=max;
    if(meter.value!==n) meter.value=n;
    const text=Math.ceil(n)+' / '+max;
    if(value.textContent!==text) value.textContent=text;
  }};
}
export class CrucibleHUD {
  readonly root=node('section','','cr-hud');
  private shell=gauge('晶石护壳','crucibleShell');
  private core=gauge('炉心本体','crucibleCore');
  private phase=node('strong');
  private status=node('p');
  private hint=node('small');
  private compact=node('span','','cr-compact');
  constructor(stage:HTMLElement) {
    this.root.id='crucibleHud';this.root.hidden=true;
    this.root.setAttribute('aria-label','炼金聚合炉心战况');
    this.status.setAttribute('role','status');
    this.root.append(this.phase,this.shell.wrap,this.core.wrap,this.status,this.hint,this.compact);
    stage.after(this.root);
  }
  update(b:CoreState | undefined, portal:'victory'|'abyss'|undefined) {
    this.root.hidden=!b;
    if(!b) return;
    const msg=(el:HTMLElement,txt:string)=>{if(el.textContent!==txt) el.textContent=txt;};
    const faraday=b.encounter==='faraday';
    const count=b.anchors.filter(a=>!a.broken).length;
    this.shell.rename(faraday?line('稳压节点','Regulators'):line('晶石护壳','Crystal shell'));
    this.root.setAttribute('aria-label',term(b.name ?? '炼金聚合炉心'));
    this.shell.update(b.shellHp,b.shellMax);this.core.update(b.hp,b.maxHp);
    msg(this.phase,term(b.name ?? '炼金聚合炉心')+' · '+b.phaseText);
    const state=b.dead?'炉心熄灭 · 出口已开启':b.falling?'警告：炉心坠落，撤离正下方！':
      faraday && b.overloadTicks>0?line('失磁过载 · 易伤 ×1.5','Core exposed · ×1.5'):
      b.overloadTicks>0?'重摔过载 · 易伤 ×1.8':b.stunTicks>0?'护壳碎裂 · 炉心硬直':
      b.telegraphTicks>0?'蓄力预警 · 立即进入掩体！':faraday?(b.phase===1?line('稳压节点 ','Regulators ')+count+' / 3':
        b.phase===2?line('反射铁屑或点燃气泡','Reflect iron or ignite bubbles'):line('熔核已暴露','Core exposed')):
      '承重锚链 '+count+' / '+b.anchors.length;
    msg(this.status,state);
    const short=faraday?line('法拉第','Faraday'):term(b.name ?? '熔金炉心');
    const cue=b.dead?line('出口已开','Exit open'):b.telegraphTicks>0?line('避开脉冲','Take cover'):
      faraday && b.phase===1?line('节点 ','Nodes ')+count+'/3':
      faraday && b.phase===2?line('磁锚反弹','Reflect iron'):b.phaseText;
    msg(this.compact,short+' · '+cue+' · '+Math.ceil(b.hp)+'/'+b.maxHp);
    const direction=portal?'[E / ↓] 开启结算 / 深渊抉择':'从核心门进入后，再选择归档或继续探索';
    const advice = b.hint ? term(b.hint) : tips[b.phase] ?? '';
    msg(this.hint,b.name && b.dead ? '出口已解封 · [E / ↓] 前往圣山' : b.dead ? direction : advice);
    this.root.dataset.warning=String(!b.dead && (b.falling || b.telegraphTicks>0));
  }
}
