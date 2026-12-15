import type { Enemy } from '../EnemyBody';
import type { Rig } from '../ModularWeapons';
import type { ResponseState } from './BiomeInteractiveEnemies';

const falling = new Set(['环境坍塌','环境刚体砸击','环境落石','环境碎片','环境断链']);
const hot = new Set(['FIREBALL','火焰','熔岩','环境爆燃','环境铝热剂','THERMITE_LANCE']);
const arc = new Set(['CHAIN_LIGHTNING','电击','环境电弧','环境电极']);
const beam = new Set(['SPARK_BOLT','MINING_LASER','PRISM_BEAM']);
export const physicalReactions = new Set([
  '环境短路气爆','环境盐水短路','环境油火','环境过压撞击','环境气囊坠毁','环境酸碱沸腾',
  '环境脱水脆裂','环境涡流坠毁','环境电弧撞击','环境急冷','环境背罐殉爆','环境冻油燃烧',
  '环境热冲击','环境震碎','环境破镜','环境共振','环境热裂',
]);

/** Route a lethal field reaction through the same death journal, currency and telemetry as normal hits. */
export function rupture(e: Enemy, source: string) {
  e.hurt(Math.max(1, e.hp) * 32, source);
  return 0;
}

export function rigImpact(e: Enemy, rig: Rig) {
  const r = e.response;
  if (e.dead || !r) return;
  if (r.kind === 'refracting_prism_wraith' && rig.PAYLOAD === 'iron') rupture(e, '环境破镜');
  if (r.kind === 'supercooled_brittle_spider' && rig.CHASSIS === 'rail') rupture(e, '环境震碎');
  if (rig.CHASSIS === 'pulse') resonance(e);
  if (rig.FIELD_MOD === 'coolant') {
    if (r.kind === 'crucible_solderer') rupture(e, '环境急冷');
    if (r.kind === 'ballast_lurker') r.crash = true;
  }
}
export function resonance(e: Enemy) {
  if (e.kind === 'resonant_tuning_warden') rupture(e, '环境共振');
}

export function reactToHit(e: Enemy, r: ResponseState, n: number, hit: string, direct: boolean, front: boolean) {
  if (physicalReactions.has(hit)) return n;
  switch (r.kind) {
    case 'rock_shell_carrier':
      if (falling.has(hit)) return Math.max(n, e.hp * 32);
      if (hit === '下砸' || hit === '环境爆燃') r.fracture = 90;
      if (hot.has(hit) && hit !== '环境爆燃') return rupture(e, '环境热裂');
      if (front && direct && n < 25 && !r.fracture) { e.flash = 4; return 0; }
      return r.fracture ? 2 * n : n;
    case 'marsh_gas_cyst':
      if (hot.has(hit) || arc.has(hit) || hit === 'SPARK_BOLT') return rupture(e, '环境短路气爆');
      break;
    case 'arcing_hydra':
      if (arc.has(hit)) return e.wetConductor ? rupture(e, '环境盐水短路') : 0;
      if (hot.has(hit) && e.stains.oiled > 0) return rupture(e, '环境油火');
      break;
    case 'ballast_lurker':
      if (hit === 'CRYO_JET') r.crash = true;
      return r.deep && direct ? n * .32 : n;
    case 'alkaline_spore_sac':
      if (hot.has(hit)) return rupture(e, '环境脱水脆裂');
      if (hit === '腐蚀') return 0;
      break;
    case 'acid_drip_leech':
      if (hit === '腐蚀') return 0;
      break;
    case 'mag_lev_hammerguard':
      if (hit === '环境涡流' || hit === 'FLUX_PULSE') { r.crash = true; return 0; }
      if (arc.has(hit)) { r.rush = 36; e.vx = -e.lastSide * 4; return 0; }
      break;
    case 'crucible_solderer':
      if (hit === 'WATER_FLASK' || hit === 'CRYO_JET') return rupture(e, '环境急冷');
      if (hot.has(hit)) return rupture(e, '环境背罐殉爆');
      break;
    case 'cryo_oil_leech':
      if (hot.has(hit)) return rupture(e, '环境冻油燃烧');
      if (direct) {
        const absorbed = Math.min(n, r.armor);
        r.armor -= absorbed;
        return n - absorbed;
      }
      break;
    case 'supercooled_brittle_spider':
      if (hit === '下砸') return rupture(e, '环境震碎');
      if (hit === '环境蒸汽') return rupture(e, '环境热冲击');
      break;
    case 'refracting_prism_wraith':
      if (hit === '踢击') return rupture(e, '环境破镜');
      if (front && beam.has(hit) && !r.clouded) { r.reflected = e.lastSide; return 0; }
      break;
    case 'resonant_tuning_warden':
      if (hit === '下砸') return rupture(e, '环境共振');
  }
  return n;
}
