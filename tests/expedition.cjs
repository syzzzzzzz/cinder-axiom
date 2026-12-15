const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { WizardLab } = require('../.test-build/gameplay/WizardLab');
const { DungeonLab } = require('../.test-build/gameplay/DungeonLab');
const { generateMacroTower } = require('../.test-build/gameplay/MacroTower');
const { generateBossCathedral } = require('../.test-build/gameplay/BossCathedral');
const { GameStructures } = require('../.test-build/game/GameStructures');
const { DungeonActorWake } = require('../.test-build/game/DungeonActorWake');
const { LoreDirector } = require('../.test-build/lore/LoreDirector');
const { storeDungeonFrame, restoreDungeonFrame } = require('../.test-build/game/DungeonCheckpoint');

function dungeon(seed = 'AUDIT-PLAIN', depth = 1) {
  const d = new DungeonLab(new SimulationEngine(), new WizardLab(), generateMacroTower, generateBossCathedral);
  d.start(seed, {large: true});
  if (depth > 1) d.jump(depth);
  return d;
}
async function resume(d) {
  const structures = new GameStructures(d.sim);
  structures.bind(true);
  const lore = new LoreDirector();
  lore.startRun(d.run.seed);
  lore.next();
  lore.enter(d.run.biomeId, d.run.floor);
  const bytes = await storeDungeonFrame({dungeon: d, structures, actorWake: new DungeonActorWake(),
    lore: lore.checkpoint(), options: {}, discoveries: [], paused: false, requestedIgnition: false});
  return (await restoreDungeonFrame(bytes)).d;
}
module.exports = { dungeon, resume };
