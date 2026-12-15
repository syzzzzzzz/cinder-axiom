/** World-space hit boxes, health before depth scaling, and untranslated dictionary keys.
 * No presentation imports: generation, combat, and the handbook share stable IDs. */
function species(name: string, weakness: string, width: number, height: number, hp: number) {
  const stats: [number, number, number] = [width, height, hp];
  return {name, weakness, stats};
}
export const speciesBook = {
  rock_shell_carrier: species('岩壳背负者', '正面挡轻弹。震落顶岩，或高热裂壳。', 11, 8, 46),
  marsh_gas_cyst: species('沼气囊虫', '会放出沼气。退到远处用火星引爆气团。', 8, 9, 28),
  arcing_hydra: species('漏电水螅', '避开连通水面。盐水短路，或铺油点燃。', 10, 9, 41),
  ballast_lurker: species('压舱潜行者', '冷却气囊使其沉底，或泄洪撞墙。', 11, 7, 48),
  alkaline_spore_sac: species('孢子中和囊', '烘干菌盖，或用过量酸液击穿碱膜。', 9, 8, 36),
  acid_drip_leech: species('蚀骨酸蛭', '用磁力扯离顶壁。油层可接住滴酸。', 8, 9, 30),
  mag_lev_hammerguard: species('磁悬重锤卫', '交变磁通使其坠落，电弧可使其撞墙。', 10, 10, 58),
  crucible_solderer: species('坩埚焊锡工', '趁修补时用水急冷，或点燃背罐。', 10, 9, 43),
  cryo_oil_leech: species('凝油冰蛭', '冻油壳在低温再生。用火融壳引燃落油。', 10, 6, 35),
  supercooled_brittle_spider: species('过冷脆晶蛛', '避开冰迹，用下砸、磁轨或蒸汽破晶。', 11, 7, 37),
  refracting_prism_wraith: species('折射棱镜灵', '正面反射光束。烟雾遮光，铁屑或踢击碎面。', 8, 10, 40),
  resonant_tuning_warden: species('谐振音叉守卫', '岩石阻挡声波，振波或下砸使叉芯共振。', 9, 11, 49),
};
export type InteractiveEnemyKind = keyof typeof speciesBook;
export const interactiveKinds = Object.keys(speciesBook) as InteractiveEnemyKind[];
export function isInteractive(kind: string): kind is InteractiveEnemyKind {
  return Object.hasOwn(speciesBook, kind);
}
export const interactiveStats = Object.fromEntries(interactiveKinds.map(id => [id, speciesBook[id].stats])) as
  Record<InteractiveEnemyKind, [number, number, number]>;

export function initialResponse(kind: InteractiveEnemyKind) {
  return {
    kind, armor: kind === 'cryo_oil_leech' ? 18 : 0, crash: false, rush: 0, reflected: 0,
    clouded: false, deep: false, fracture: 0, released: false, repairs: 5,
  };
}
export type ResponseState = ReturnType<typeof initialResponse>;
