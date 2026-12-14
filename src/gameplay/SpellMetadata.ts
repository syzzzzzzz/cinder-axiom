import { ELEMENT_STATS, isElement } from './ElementSpellStats';
import { MODIFIER_NAMES, PROJECTILE_NAMES, spells, type Modifier, type Projectile } from './WandCatalog';
import type { Amp } from './WandChains';

export type PhysicalTag = '点燃' | '低温' | '熔穿' | '造水' | '粘滞' | '挥发'
  | '强气流' | '导热' | '导电' | '折射' | '筑墙' | '高反噬';
export interface SpellMetadata {
  id: string;
  name: string;
  role: 'trigger' | 'payload' | 'modifier';
  summary: string;
  tags: PhysicalTag[];
  statsText: string[];
  tradeoff?: string;
  comboTip: string;
}
type Entry = [string, PhysicalTag[], string[], string, string?];
const triggers: Record<Modifier, Entry> = {
  POWDER_PACK: ['撞击附带火药像素。',['点燃'],['粉末 7 粒'],'先用挖掘光束开窗，再投向储液槽。'],
  SHARD_IMPACT: ['泥团命中时散出能切割敌人的晶屑。',['低温'],['碎片 5 粒'],'朝脆化敌人脚边发射。'],
  ETHER_PRIMER: ['焦油网首次碰撞时附带一枚乙醚雾弹。',['挥发'],['每次施法 1 枚'],'铺完气云再点火。'],
  TIMED_SPARK: ['命中后延时释放火星。',['点燃'],['引信 30 帧'],'借反冲拉开自己与气云的距离。'],
  NONE: ['不附加条件，直接释放载体。', ['导热'], ['额外法力 0'], '先用水瓶造池，再换电杖通电。'],
  OIL_PRIMER: ['油面或沾油目标触发完整爆燃。', ['点燃'], ['沾油阈值 >8%'], '把油泼在低洼处，等敌人踏入再发射火球。'],
  TRIPLE_CAST: ['同时向三个方向投射当前载体。', ['强气流'], ['投射数 3', '侧弹偏角 ±11°'], '在漏斗上方齐射铺满流体。', '载体耗魔 ×3'],
  TRIGGER_LIGHTNING: ['载体命中时向周边释放电弧。', ['导电'], ['额外法力 4'], '把水引过金属网，让落点电弧沿水导通。'],
  FLAME_TRAIL: ['弹道途经空气时留下火焰。', ['点燃'], ['额外法力 3'], '向油池上方平射，以尾焰点燃油面。'],
  WET_CRIT: ['命中潮湿目标时放大伤害。', ['造水','导电'], ['潮湿阈值 >15%', '暴击 ×2.5'], '先泼水打湿目标，再近距离放电。'],
};
const carriers: Record<Projectile, Entry> = {
  SPARK_BOLT: ['快速发射一枚带电火花。', ['导电'], [], '把火花打在浮油下方的导电水面。'],
  FIREBALL: ['撞击时爆燃并加热相邻表面。', ['点燃','导热'], [], '瞄准头顶冰塞，让热量融开储液池。'],
  WATER_FLASK: ['打碎水瓶，留下导电水洼。', ['造水'], [], '先压灭火焰，再对积水使用电弧。'],
  OIL_FLASK: ['撞击时撒出浮油。', ['点燃'], [], '沿斜坡泼油，等油漫到敌人脚下再点火。'],
  ACID_FLASK: ['撞击时释放腐蚀性液体。', ['熔穿'], [], '用酸削弱炮台，再从侧面攻击。'],
  MINING_LASER: ['持续按住 0.2 秒后开掘，轻点仅预热。', ['熔穿','导热'], [], '瞄准油罐底部木塞，在敌群上方开孔。'],
  CHAIN_LIGHTNING: ['瞬时放电，沿水体或金属传导。', ['导电'], [], '先引水进低地，再把金属桥当电极。'],
  THERMITE_LANCE: ['落点撒下铝热粉并点燃高温核心。', ['熔穿','导热'], ['铝热剂 18 像素','点火核 900°C'], '从上层向楼板发射，让熔穿点成为泄洪口。','后坐力高，落点极热'],
  CRYO_JET: ['喷出冷凝胶，结冰并使目标脆化。', ['低温'], ['凝胶 14 粒'], '先速冻水面，再炸碎脆化敌人。','射程短，可能冻住脚下'],
  TAR_WEB: ['扇形焦油网粘墙并阻滞敌人。', ['粘滞','点燃'], [], '先在狭道顶端挂网，再从安全距离点火。','焦油起火可能封住退路'],
  ETHER_BOMB: ['撞碎后同时留下乙醚与可燃气云。', ['挥发','点燃'], ['燃气注入 0.45'], '从上风侧投瓶，脱离气云再以火花引燃。','微弱火星也会引燃自身周围气云'],
  MUD_GLOB: ['砸出厚泥团，可加热烤干成墙。', ['筑墙'], ['泥团 12×12 像素'], '先堵门，再用激光烘干泥墙。','泥墙也会挡住自己的射线'],
  PRISM_BEAM: ['瞬发光束在棱镜中分裂，末端加热。', ['折射','导热'], ['加热 +220°C','分束 ±25° / 0°','递归上限 2'], '斜向照射棱镜柱，让分束绕开掩体。','烟雾和蒸汽使伤害减半'],
};
const amplifiers: Record<Amp, [string, ...Entry]> = {
  STABLE_FOCUS:['稳定聚焦','收束散射并延长光束。',['熔穿'],['散射 0°','挖掘射程 ×1.25'],'在远处开凿薄楼板。'],
  HIGH_PRESSURE:['高压水箭','给载体以更快初速。',['造水'],['初速 ×1.8','射程 ×1.4'],'越过沟槽将水送到金属网。'],
  BALANCED: ['平衡增幅','保持法杖的基础性能。',['导热'],['额外法力 0'],'先稳定施放铺场载体，再切换另一把杖。'],
  OVERHEAT: ['过载余热','放大爆燃，在身边散热冒火。',['点燃','高反噬'],['施法区 +90°C'],'站在上风侧，对远处油池点火。','可能点燃自身油渍'],
  RECOIL: ['高压反冲','施法时冲击空气并反推施法者。',['强气流'],['反向速度 +2.4 像素/帧'],'借反冲后撤，避开正面的火焰。','悬崖边射击可能坠落'],
  BLOOD: ['脆化血契','缩短充能时间，使潮湿与酸蚀更加危险。',['高反噬'],['充能时间 ×0.5'],'在干燥高台持续射击，避开酸池。','潮湿与酸液伤害翻倍'],
  FOCUS: ['聚光聚焦','延长射程且可穿过目标。',['折射','高反噬'],['射程 ×1.8','耗魔 ×2'],'站在烟层上方贯穿成列敌人。','烟尘会迅速耗尽射程'],
};
export const SPELL_METADATA: Record<string, SpellMetadata> = Object.create(null);
function reg(id: string, name: string, role: SpellMetadata['role'], e: Entry, stats: string[] = []) {
  const [summary,tags,lines,comboTip,tradeoff] = e;
  SPELL_METADATA[id] = {id,name,role,summary,tags,statsText:[...stats,...lines],comboTip,tradeoff};
}
for (const id of Object.keys(triggers) as Modifier[]) reg(id, MODIFIER_NAMES[id], 'trigger', triggers[id]);
for (const id of Object.keys(carriers) as Projectile[]) {
  const [mana,damage,,,range] = spells[id];
  const stat=['法力 '+mana,'基础直伤 '+damage,'射程 '+range+' 像素'];
  if(isElement(id)) {
    const e=ELEMENT_STATS[id];
    stat.push('间隔 '+e.delay+' 秒','散射 '+e.spread+'°',e.speed?'速度 '+e.speed+' 像素/秒':'瞬发光束');
  }
  reg(id, PROJECTILE_NAMES[id], 'payload', carriers[id], stat);
}
for (const id of Object.keys(amplifiers) as Amp[]) {
  const [name,...data] = amplifiers[id];
  reg(id,name,'modifier',data);
}
