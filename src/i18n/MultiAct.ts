import { line } from './Expedition';
import { stories, type Story } from '../gameplay/events/MultiActChains';
export const storyName=(a:Story)=>[
  line('测绘师的遗留信标','Surveyor beacon'),line('叛逃学徒的欠债','Apprentice debt'),
  line('失控电解阵','Galvanic array'),
][stories.indexOf(a.id)];

export function storyHint(a:Story) {
  if(a.id===stories[0]) return [
    line('清障后通电','Clear then power'),
    line('左取线圈 / 右蓄能','Left take / right store')+' · '+a.frequency+' Hz',
    line('开启避难所','Open shelter'),
  ][a.act-1];
  if(a.id===stories[1]) return [
    line('泼水相救 / 交互掠夺','Quench to save / use to rob'),
    a.ally ? line('升阶 · 商店半价','Upgrade · half price') : line('清道夫埋伏','Ambush'),
    a.ally ? line('领取稳定核','Stabilizer') : line('复仇构装','Revenge construct'),
  ][a.act-1];
  return [
    line('盐水桥接 / 砸毁','Brine or smash'),
    a.power ? line('锻造 · 小心电弧','Forge · arc rain') : line('搜刮残骸','Salvage'),
    a.power ? line('领取零热核','Zero heat') : line('启动电障 · 穿过对侧','Start then cross'),
  ][a.act-1];
}
