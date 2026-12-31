import { STOCK, stockCircuit } from './StarterCircuits';
import { ABYSS_PARTS } from './meta/AbyssParts';
import { wand, type WandSlot } from './WandCatalog';
import { RIG_CAPACITY } from './RigEnergy';

export const SLOTS = ['CHASSIS', 'PAYLOAD', 'FIELD_MOD', 'COUPLER'] as const;
export type RigSlot = typeof SLOTS[number];

// Tuning in simulation units only. A chamber establishes the cadence; other parts are additive
// loads per shot. A charged doublet pays for both packets at launch, not twice on contact.
function part<Id extends string>(id: Id, slot: RigSlot, name: string, hint: string, energy: number,
  heat: number, recoil: number, speed: number) {
  return Object.freeze({ id, slot, name, hint, energy, heat, recoil, speed });
}
export const PARTS = Object.freeze({
  jet: part('jet', 'CHASSIS', '喷流管', '快速直射打单体', 3, 3, .015, 5),
  rail: part('rail', 'CHASSIS', '平行双铜轨', '金属载荷加速贯击', 5, 14, .34, 6),
  prism: part('prism', 'CHASSIS', '棱镜聚光筒', '光束遇棱晶分叉', 10, 12, .03, 1),
  mortar: part('mortar', 'CHASSIS', '抛射臼炮', '越过掩体抛射击退', 7, 9, .42, 3.6),
  pulse: part('pulse', 'CHASSIS', '近身振波器', '短距气浪推散近敌', 5, 7, .16, 7),
  drill: part('drill', 'CHASSIS', '破岩钻束', '长按才切穿岩层', 7, 9, .05, 1),

  empty: part('empty', 'PAYLOAD', '空仓纯能', '纯能直击不留残渣', 0, 0, 0, 0),
  iron: part('iron', 'PAYLOAD', '铁屑仓', '撞击溅出磁性铁屑', 1, 2, .18, -.25),
  oil: part('oil', 'PAYLOAD', '黑油雾仓', '洒出可引燃油雾', 2, 1, .04, -.35),
  brine: part('brine', 'PAYLOAD', '盐水仓', '铺设导电盐水带', 2, 0, .06, -.3),
  mercury: part('mercury', 'PAYLOAD', '水银仓', '沉底导电受磁偏转', 4, 2, .26, -.7),
  acid: part('acid', 'PAYLOAD', '酸液仓', '腐蚀护甲与岩壁', 6, 3, .1, -.5),

  igniter: part('igniter', 'FIELD_MOD', '点火引信', '点燃木头与油面', 1, 2, 0, 0),
  electrode: part('electrode', 'FIELD_MOD', '高压电极头', '电解盐水冒出气泡', 4, 18, .06, 0),
  flux: part('flux', 'FIELD_MOD', '交变磁通线圈', '涡流加热金属弱点', 5, 11, .05, .2),
  magnet: part('magnet', 'FIELD_MOD', '永磁导环', '磁钉牵引披甲敌人', 2, 3, .02, .3),
  coolant: part('coolant', 'FIELD_MOD', '液冷散热套', '急冷命中处并散热', 2, -8, .04, -.1),
  galvanic: part('galvanic', 'FIELD_MOD', '铜铁原电池', '遇电解液原电腐蚀', -1, -4, .08, 0),

  direct: part('direct', 'COUPLER', '标准直发', '命中立即释放载荷', 0, 0, 0, 0),
  delay: part('delay', 'COUPLER', '延时火花阀', '命中后延迟打火', 2, 2, .02, 0),
  twin: part('twin', 'COUPLER', '双腔同步喷射', '同步双发热耗翻倍', 0, 0, 0, -.15),
  vent: part('vent', 'COUPLER', '蒸汽泄压阀', '热量转化为蒸汽冲击', 1, 0, .03, 0),
  reverse: part('reverse', 'COUPLER', '极性反转开关', '反转电极与磁场方向', 1, 1, .01, 0),
});
// Core parts are a separate 23-entry codex; abyss gear is a bonus, not a requirement.
export const ALL_PARTS = Object.freeze({ ...PARTS, ...ABYSS_PARTS });
export type PartId = keyof typeof ALL_PARTS;
export type Rig = Partial<Record<RigSlot, PartId>>;
export const BASE_RIG = STOCK.oil;

export function isRig(value: unknown): value is Rig {
  if (!value || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype) return false;
  return Object.entries(value).every(([slot, id]) =>
    typeof id === 'string' && Object.hasOwn(ALL_PARTS, id) && ALL_PARTS[id as PartId].slot === slot);
}
export function readyRig(rig: Rig): rig is Required<Rig> {
  for (const key of SLOTS) {
    const id = rig[key];
    if (!id || ALL_PARTS[id]?.slot !== key) return false;
  }
  return true;
}
const colors: Partial<Record<PartId, string>> = {
  superrail:'#6ddaff', thermite:'#ff7533',
  igniter: '#ffa752', electrode: '#9fdcff', flux: '#ffa9fb', magnet: '#ea99ff',
  galvanic: '#f0bf76', coolant: '#87ffdd', drill: '#80f5ff', acid: '#c2ff78',
};
const short: Partial<Record<PartId, string>> = {
  superrail:'超导', thermite:'铝热',
  jet: '喷流', rail: '铜轨', mortar: '臼炮', pulse: '振波', prism: '棱光', drill: '钻束',
  oil: '黑油', iron: '铁屑', brine: '盐水', acid: '酸液', mercury: '水银',
  igniter: '点火', electrode: '放电', flux: '涡流', magnet: '磁吸', coolant: '冷却', galvanic: '原电',
};
const delays: Partial<Record<PartId, number>> = {
  superrail: 9, jet: 7, rail: 9, mortar: 15, pulse: 9, prism: 13, drill: 9 };
function calculate(r: Rig) {
  let energy = 0, heat = 0, recoil = 0, speed = 0;
  for (const slot of SLOTS) {
    const id = r[slot];
    if (!id) continue;
    const p = ALL_PARTS[id];
    energy += p.energy; heat += p.heat; recoil += p.recoil; speed += p.speed;
  }
  const { CHASSIS: body, PAYLOAD: load, FIELD_MOD: mod, COUPLER: valve } = r;
  const ready = readyRig(r), danger = body === 'drill' || load === 'acid' || load === 'thermite';
  const count = valve === 'twin' ? 2 : 1;
  const metal = load === 'iron' || load === 'mercury';
  if (metal && (body === 'rail' || body === 'superrail')) speed *= body === 'rail' ? 1.9 : 2.1;
  if (body === 'prism' || body === 'drill') speed = 1; // ray direction length
  const color = ready ? colors[body!] ?? colors[load!] ?? colors[mod!]! : '#81939f';
  const stock = stockCircuit(r);
  const name = ready ? (stock ? '初式' : '') + short[body!] + ' · ' + (short[load!] ?? '') + short[mod!] :
    body || load || mod || valve ? '待补零件' : '空备用框架';
  return Object.freeze({
    name, color, danger, stock, delay: body ? delays[body]! : 0, ready, count, metal,
    energy: Math.max(1, energy * count), heat: Math.max(0, heat * count),
    recoil: recoil * count, speed: Math.max(0, speed),
    rgb: parseInt(color.slice(1), 16),
  });
}
// Runtime loadouts are replaced, never mutated. Drafts in the bench need not be frozen.
const compiled = new WeakMap<Rig, ReturnType<typeof calculate>>();
export function rigStats(rig: Rig) {
  if (!Object.isFrozen(rig)) return calculate(rig);
  let stats = compiled.get(rig);
  if (!stats) { stats = calculate(rig); compiled.set(rig, stats); }
  return stats;
}
export function rigWand(source: Rig): WandSlot {
  if (!isRig(source)) throw new RangeError('Invalid rig');
  const rig = Object.freeze({ ...source });
  const stats = rigStats(rig);
  const carrier = rig.CHASSIS === 'drill' ? 'MINING_LASER' :
    rig.CHASSIS === 'prism' ? 'PRISM_BEAM' : 'SPARK_BOLT';
  return {
    ...wand(stats.name, 'NONE', carrier, stats.delay, 22, 90, 33, 0, 5),
    rig, charge: RIG_CAPACITY, heat: 0, overheated: false, aliquot: 0,
  };
}
