import type { BiomeId } from './Biomes';
import { BIOMES } from './Biomes';
import * as M from '../core/materials';
const form = (biome:BiomeId, id:string, title:string, method:string, materials:readonly number[]) =>
  ({id,title,method,materials,enemies:BIOMES[biome].enemies});
export const BIOME_GRAMMAR = {
  MINES:form('MINES','DOUBLE_DECK_MINE','百年双层矿井木构','横廊与方井',[M.WOOD,M.OIL,M.GUNPOWDER,M.WATER]),
  FLOODED:form('FLOODED','CASCADE_POWER_WELL','阶梯水电站深井','圆洞与落水竖井',[M.WATER,M.METAL,M.WOOD]),
  CORROSIVE:form('CORROSIVE','SEALED_VENT_HUB','密闭毒气通风枢纽','窄管与气密舱',[M.ACID,M.ACID_GAS,M.STICKY_TAR]),
  FOUNDRY:form('FOUNDRY','TRIPLE_HEARTH','三层巨型导热熔炉腔','巨腔与悬挂栈桥',[M.METAL,M.LAVA,M.THERMITE]),
  FROZEN_VAULT:form('FROZEN_VAULT','RIFT_ICE_BRIDGE','断崖斜坡冰桥窟','冰楔与斜桥',[M.ICE,M.CRYO_GEL,M.WATER]),
  CRYSTAL_HALL:form('CRYSTAL_HALL','PRISM_AXIS_TEMPLE','对称棱镜光路圣殿','镜像中轴祭坛',[M.PRISM_CRYSTAL,M.CRYSTAL]),
} as const;
