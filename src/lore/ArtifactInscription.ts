import { ARTIFACT_INSCRIPTIONS } from './LoreData';

export type WandOrigin = 'CURSED_WAND' | 'REFORGED_WAND';
type GearSignature = { origin?: WandOrigin; projectile?: string; modifier?: string; amplifier?: string };
const aliases: Readonly<Record<string, string>> = {
  CHAIN_LIGHTNING: 'ARC_LIGHTNING', TRIGGER_LIGHTNING: 'ARC_LIGHTNING', HIGH_PRESSURE: 'PRESSURE_WATER',
  TNT: 'TNT', BOMB: 'TNT', POWDER_PACK: 'TNT', ETHER_PRIMER: 'ETHER_BOMB',
};
function entry(key?: string): string | undefined {
  if (!key) return;
  const id = Object.hasOwn(aliases,key) ? aliases[key] : key;
  if (Object.hasOwn(ARTIFACT_INSCRIPTIONS,id))
    return ARTIFACT_INSCRIPTIONS[id as keyof typeof ARTIFACT_INSCRIPTIONS];
}
/** Resolve the object's provenance before its core spell and optional accessory imprints. */
export function artifactInscription(w: GearSignature, focused?: string) {
  return entry(w.origin) ?? entry(focused) ?? entry(w.projectile) ?? entry(w.modifier) ?? entry(w.amplifier);
}
