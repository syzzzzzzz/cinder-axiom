import { english } from '../../i18n/locale';

const script = {
  pascal_hydro_titan: [
    ['水闸开启。', 'Gates opening.'],
    ['封顶。让压力替我说话。', 'Vents sealed. Let pressure speak.'],
    ['主舱破裂，回流！', 'Hull breached. Reverse flow!'],
  ],
  faraday: [
    ['磁笼谐振校准——清除非授权热源。', 'Cage calibrated. Purge stray heat.'],
    ['警告：线圈温度突破居里点，解除安全限幅。', 'Curie point breached. Limiters off.'],
    ['核心失稳……你们根本不知道下面关着什么！', 'You have no idea what lies below!'],
  ],
  crucible: [
    ['坩埚重燃，万物皆为燃料。', 'Rekindled. All things are fuel.'],
    ['日冕约束坍缩——见证纯粹热力学。', 'Corona collapse. Witness pure heat.'],
    ['规则正在熔解……秩序终将重铸。', 'Laws melt. Order will be recast.'],
    ['检测到观测者全知协议——启动法则重构！', 'Observer detected. Rewriting laws!'],
  ],
  faraday_superconducting: [
    ['双环反相。你的电弧是我的补给。', 'Opposed rings. Your arcs feed me.'],
    ['超导脉冲就绪。抽空舱内氧气。', 'Pulse ready. Evacuating oxygen.'],
    ['通风道重启……磁笼无法闭合！', 'Vents open. Cage will not seal!'],
  ],
  crucible_fission_corona: [
    ['裂变日冕点燃。铁屑归炉。', 'Corona lit. Iron returns to me.'],
    ['约束坍缩，黑雨将至。', 'Containment lost. Black rain falls.'],
    ['熔金倒流……是谁凿开了冷却口？', 'Backflow! Who opened the vents?'],
  ],
} as const;
export type DramaBoss = keyof typeof script;
export type DramaMemory = { dramaMask?: number };
export type DramaCue = 'coilChord' | 'coreChord';
export const DRAMA_HOLD_MS = 120;

export function speaker(physical: boolean, variant?: unknown): DramaBoss {
  if (variant === 'pascal_hydro_titan') return variant;
  if (variant === 'faraday_superconducting' || variant === 'crucible_fission_corona') return variant;
  return physical ? 'faraday' : 'crucible';
}

// Only this bitmask crosses a checkpoint. Never store animation time or advance a physics RNG for a cue.
export function nextDrama(memory: DramaMemory, id: DramaBoss, hp: number, maxHp: number,
  hiddenPhase = false, en = english) {
  if (!(hp > 0) || !(maxHp > 0)) return;
  const mask = memory.dramaMask ?? 0;
  const beat = hiddenPhase && id === 'crucible' ? 3 : !(mask & 1) ? 0 :
    hp <= maxHp * .60 && !(mask & 2) ? 1 : hp <= maxHp * .25 ? 2 : -1;
  if (beat === -1 || mask & (1 << beat)) return;
  memory.dramaMask = mask | (1 << beat);
  const cue: DramaCue = id.startsWith('faraday') ? 'coilChord' : 'coreChord';
  return { beat, cue, line: script[id][beat]![en ? 1 : 0] };
}
