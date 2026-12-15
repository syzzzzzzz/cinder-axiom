// Abyss rewards extend the runtime registry, never the denominator of the field codex.
export const ABYSS_PARTS = Object.freeze({
  superrail: Object.freeze({
    id:'superrail', slot:'CHASSIS', name:'超导磁轨', hint:'低热贯穿磁性目标',
    energy:9, heat:6, recoil:.19, speed:7,
  } as const),
  thermite: Object.freeze({
    id:'thermite', slot:'PAYLOAD', name:'铝热剂弹仓', hint:'落点释放灼热颗粒',
    energy:8, heat:13, recoil:.12, speed:-.6,
  } as const),
});
export type AbyssId = keyof typeof ABYSS_PARTS;
export function legendary(id: unknown): id is AbyssId {
  return typeof id === 'string' && Object.hasOwn(ABYSS_PARTS, id);
}
