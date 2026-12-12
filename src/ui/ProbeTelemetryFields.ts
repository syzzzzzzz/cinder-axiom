import { properties } from '../core/materials';
import type { LabProbes, ProbeKind } from '../lab/LabProbes';

export type Ring = ReturnType<LabProbes['history']>;
export const PROBE_KINDS: readonly ProbeKind[] = ['point','line','region'];
export const CHANNELS = {
  temperature: '温度 · °C', speed: '风速 · px/tick', staticPressure: '静压 · 相对量',
  dynamicPressure: '动压 · 相对量', vorticity: '涡量 · 相对量', oxygen: '含氧量 · %',
  overview: '七轨同屏 · 各轨独立缩放', voltage: '电势 V', currentDensity: '电流密度 |J|',
  magneticMagnitude: '磁感应 |B|', eddyHeat: '涡流热功率', charge: '界面电荷',
  alkalinity: '碱度余量', totalCurrent: '截面总电流 I', magneticFlux: '框磁通 ΦB', fluxRate: '磁通变化率',
  irradiance: '入射照度 · 相对量', fuelGas: '可燃气 · %',
};
export const fields: Record<string,string> = {
  voltage:'电势 V（模拟）', currentDensity:'电流密度 |J|', totalCurrent:'有向总电流 I',
  magneticX:'磁感应 Bx', magneticY:'磁感应 By', magneticZ:'磁感应 Bz', magneticMagnitude:'磁场强度 |B|',
  eddyHeat:'涡流热功率（模拟/s）', electricHeat:'传导热功率（模拟/s）', charge:'待反应电荷（模拟）',
  alkalinity:'局部碱度余量（非 pH）', magneticFlux:'磁通量 ΦB', fluxRate:'磁通变化率 dΦB/dt（模拟/s）',
  tick:'模拟步', seconds:'模拟时间 s', timestampMs:'会话时间 ms', material:'材质', phase:'相态', density:'相对密度',
  temperature:'温度 °C', dTdt:'升温率 °C/s', qx:'热通量 X', qy:'热通量 Y', margin:'相变/燃点余量 °C',
  vx:'风速 X · px/tick', vy:'风速 Y · px/tick', speed:'合风速 px/tick', direction:'风向 °',
  staticPressure:'静压（相对）', dynamicPressure:'动压（相对）', vorticity:'局部涡量', oxygen:'氧气 %',
  fuelGas:'热解气 %', fuelVoxelPct:'可燃气相像素 %', inertVoxelPct:'惰性气相像素 %',
  toxicVoxelPct:'有害气相像素 %', steamVoxelPct:'蒸汽像素 %', status:'过程', conductive:'导电性',
  energized:'通电状态', jouleHeat:'焦耳热（模拟单位）', irradiance:'RC 入射照度（相对）',
  red:'照度 R', green:'照度 G', blue:'照度 B', lightSourceTick:'光源步', lightAvailableTick:'回读步',
  lightSourceFrame:'光源帧', lightBackend:'照度后端', meanNormalVelocity:'平均法向风速 px/tick',
  peakSpeed:'峰值风速 px/tick', meanStaticPressure:'平均静压（相对）', liquidPxPerSec:'液体通量 px/s',
  powderPxPerSec:'粉末通量 px/s', gasPxPerSec:'气相通量 px/s', liquidMassPerSec:'液体质量通量（相对/s）',
  powderMassPerSec:'粉末质量通量（相对/s）', gasMassPerSec:'气体质量通量（相对/s）',
  eulerVolumePerSec:'欧拉截面体积流率（相对/s）', heatFlowPerSec:'截面热流率（相对/s）',
  meanTemperature:'区域平均温度 °C', minTemperature:'最低温 °C', maxTemperature:'最高温 °C',
  sensibleHeat:'网格显热 · 相对 20°C（求解器单位）', heatCapacity:'网格热容（求解器单位）',
  rigidCount:'刚体数', kineticEnergy:'刚体总动能（相对）',
  liquidPressure:'液体表压（水柱像素 · 求解器单位）',
  pulsePressure:'瞬态压差（相对）', airTemperature:'气流温度 °C', legacyLux:'Legacy 照度（相对）',
  legacyAvailableTick:'Legacy 回读步', legacyFrame:'Legacy 来源帧',
  advectedHeatPerSec:'平流热流率（相对/s）', conductiveHeatPerSec:'传导热流率（相对/s）',
};
for (let i=1;i<=5;i++) {
  fields['material'+i]='材质 '+i; fields['count'+i]='像素数 '+i; fields['rate'+i]='库存净变化 '+i+' · px/s';
  fields['conversionRate'+i]='反应净转化 '+i+' · px/s';
}
const states = ['沸腾','热解','酸蚀','升华','燃烧','休眠'];
const phases = ['固体','散粒','液体','气体','火焰'];
export const name = (kind:ProbeKind,id:number) => (kind==='point'?'CH':kind==='line'?'L':'R')+id;
export const number = (v:number) => !Number.isFinite(v) ? '—' :
  Math.abs(v)>0 && Math.abs(v)<0.002 ? v.toExponential(1) : String(Number(v.toFixed(3)));
export function formatReading(key:string,v:number) {
  if (!Number.isFinite(v)) return '—';
  if (/^material\d*$/.test(key)) return properties[v]?.nameZh ?? '—';
  if (key==='phase') return phases[v] ?? '—';
  if (key==='status') return states.filter((_label,i)=>v & (1<<i)).join('、') || '稳定';
  if (key==='energized') return v ? '通电' : '未通电';
  if (key==='lightBackend') return v ? 'RC' : '—';
  return number(v);
}
