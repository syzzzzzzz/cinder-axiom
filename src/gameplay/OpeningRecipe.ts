import type { RoguelikeRun } from './RoguelikeRun';
import type { Wands } from './Wands';
import { startPair, type Amp, START_KITS } from './WandChains';
import type { Modifier, Projectile, WandSlot } from './WandCatalog';
import type { Element } from './AlchemyAnvil';
import { BASE_RIG, type Rig } from './ModularWeapons';
import { newToolbox } from './PartsInventory';

// Store on the run, not a WeakMap: reloading at spawn must not duplicate bottles or stockpile recipes.
export type OpeningRecipe = { bottle: Element; mods: Modifier[]; shots: Projectile[]; amps: Amp[] };
function returnStartingKit(run: RoguelikeRun) {
  const prev = run.openingRecipe, bottles = run.anvil.bottles;
  if (!prev) return true;
  if (bottles[prev.bottle] < 1) return false;
  bottles[prev.bottle]--;
  run.modifiers = [...prev.mods];
  run.projectiles = [...prev.shots];
  run.amplifiers = [...prev.amps];
  run.openingRecipe = undefined;
  return true;
}
// The laboratory still exercises the original chain recipes directly.
export function issueStartingKit(run: RoguelikeRun, wands: Wands, bottle: Element, recipes: WandSlot[],
  primary: Rig = BASE_RIG) {
  if (!returnStartingKit(run)) return false;
  const bottles = run.anvil.bottles;
  run.openingRecipe = { bottle, mods: [...run.modifiers],
    shots: [...run.projectiles], amps: [...run.amplifiers] };
  bottles[bottle]++;
  if (run.large) {
    wands.startRigKit(primary);
    run.parts = newToolbox(primary);
  }
  else { wands.reset(); wands.rogue = true; wands.slots = recipes; }
  wands.ascensions = run.ascension.owned;
  for (const slot of recipes) {
    run.learnSpell(slot.projectile);
    if (!run.modifiers.includes(slot.modifier)) run.modifiers.push(slot.modifier);
    if (!run.amplifiers.includes(slot.amplifier)) run.amplifiers.push(slot.amplifier);
  }
  return true;
}
export function grantOpeningRecipe(run: RoguelikeRun, wands: Wands, id: keyof typeof START_KITS) {
  const kit = START_KITS[id];
  return issueStartingKit(run, wands, kit.bottle, startPair(id), kit.rig);
}
