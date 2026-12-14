import { type LandmarkId } from './Landmarks';
import type { SimulationEngine } from '../core/SimulationEngine';
import type { BiomeId } from './Biomes';
import { createMacroLayout } from './MacroLayout';
import { stampMacroTower } from './MacroStamp';
import { stampGrammarTower,attachGrammarRewards } from './GrammarTower';
import { placeDungeonVault, reachableVaultEntrance } from './DungeonVaultPlacement';
import { placeDeepWorkshop } from './EncounterPlacement';
import { stockFirstDepth } from './FirstDepthPacing';
import { validateDungeonMap } from './MapValidator';
import { installMainlinePressure } from './MainlinePressure';
import { chooseLandmarkPlaque } from '../lore/LandmarkPlaque';

/** Real game map factory. No player is placed in a draft that did not pass the physical validator. */
export function generateMacroTower(sim: SimulationEngine, seed: string, depth: number, biome: BiomeId,
  mutators: readonly string[] = [], withArt = true, landmarkId?: LandmarkId) {
  let failed = '';
  for (let i = 0; i < 12; i++) {
    const key = seed + '|' + depth + (i ? '|retry:' + i : '');
    // Explicit legacy fixture ids reproduce archived comparisons. Ordinary play always uses biome grammar.
    const draft = landmarkId ? stampMacroTower(sim,
      createMacroLayout(key, biome, landmarkId === 'DISTILLATION_TOWER' ? 2 : 1),
      depth, biome, mutators, withArt, landmarkId) : stampGrammarTower(sim,key,depth,biome,mutators,withArt);
    let poses:readonly {x:number;y:number}[]=[];
    let walk: typeof poses = [];
    const record = (p: typeof poses, route: typeof poses) => { poses = p; walk = route; };
    let validation = validateDungeonMap(sim.world,draft,record);
    if (validation.valid && !landmarkId && draft.grammar) {
      const vault = placeDungeonVault(sim.world, draft, poses, key);
      if (vault) {
        draft.vault = vault;
        validation = validateDungeonMap(sim.world, draft, record);
        if (validation.valid && !reachableVaultEntrance(poses, vault)) {
          failed = 'side-vault entrance unreachable';
          continue;
        }
      }
    }
    if (validation.valid) {
      if(draft.grammar)attachGrammarRewards(sim.world,draft,poses);
      if (!landmarkId && !stockFirstDepth(sim.world, draft, poses, walk)) {
        failed = 'inaccessible encounter patrol';
        continue;
      }
      if (!landmarkId) placeDeepWorkshop(sim.world, draft, walk);
      const plaque=chooseLandmarkPlaque(sim.world,draft,poses);
      if (!landmarkId) {
        installMainlinePressure(sim, draft, walk);
        sim.enableWorldElectromagnetism();
      }
      return { ...draft, plaque, validation, attempts: i + 1 };
    }
    failed = Object.entries(validation).filter(([, v]) => v === false).map(([k]) => k).join(', ');
  }
  throw Error('地牢连续 12 次未通过检测：' + failed);
}
